/**
 * usePTZ Hook
 * ===========
 * React hook for PTZ camera control with press-and-hold continuous movement.
 *
 * Usage:
 *   const {
 *     startContinuousMove,
 *     stopContinuousMove,
 *     startContinuousZoom,
 *     stopContinuousZoom,
 *     home,
 *     goToPreset,
 *     presets,
 *     activeDirection,
 *     activeZoom,
 *     isMoving,
 *     loading,
 *     error,
 *   } = usePTZ(cameraId, provider);
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import axios from '../../../api/axios';
import { sendMilestonePtzCommand } from './useMilestoneWebRTC';

export type PTZDirection =
  | 'up' | 'down' | 'left' | 'right'
  | 'up-left' | 'up-right' | 'down-left' | 'down-right';

export type ZoomDirection = 'in' | 'out';

type VMSProvider = string | undefined;

const MILESTONE_DIRECTION_MAP: Record<PTZDirection, string> = {
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  'up-left': 'upLeft',
  'up-right': 'upRight',
  'down-left': 'downLeft',
  'down-right': 'downRight',
};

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

interface ActiveOperation {
  type: 'move' | 'zoom';
  direction: string;
  seq: number;
}

export interface UsePTZResult {
  // Continuous movement actions (Press-and-Hold)
  startContinuousMove: (direction: PTZDirection, reason?: string) => void;
  stopContinuousMove: (reason?: string) => void;
  startContinuousZoom: (direction: ZoomDirection, reason?: string) => void;
  stopContinuousZoom: (reason?: string) => void;

  // Discrete actions
  move: (direction: PTZDirection) => Promise<void>;
  stop: () => Promise<void>;
  zoom: (direction: ZoomDirection) => Promise<void>;
  zoomStop: () => Promise<void>;
  home: () => Promise<void>;
  goToPreset: (presetId: string) => Promise<void>;

  // State
  activeDirection: PTZDirection | null;
  activeZoom: ZoomDirection | null;
  isMoving: boolean;
  presets: PTZPreset[];
  status: PTZStatus | null;
  loading: boolean;
  error: string | null;

  // Refresh
  refreshPresets: () => Promise<void>;
  refreshStatus: () => Promise<void>;
}

/**
 * PTZ control hook supporting continuous movement and provider dispatch.
 */
export function usePTZ(
  cameraId: string,
  provider?: VMSProvider,
  speed: number = 0.5
): UsePTZResult {
  const speedRef = useRef<number>(speed);
  speedRef.current = speed;

  const [presets, setPresets] = useState<PTZPreset[]>([]);
  const [status, setStatus] = useState<PTZStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeDirection, setActiveDirection] = useState<PTZDirection | null>(null);
  const [activeZoom, setActiveZoom] = useState<ZoomDirection | null>(null);
  const [isMoving, setIsMoving] = useState(false);

  // References for continuous movement lifecycle & race condition avoidance
  const activeOpRef = useRef<ActiveOperation | null>(null);
  const seqRef = useRef<number>(0);
  const pulseIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isRequestInProgressRef = useRef<boolean>(false);
  const cameraRef = useRef<string>(cameraId);
  const providerRef = useRef<VMSProvider>(provider);

  cameraRef.current = cameraId;
  providerRef.current = provider;

  // ── Low-level command execution ───────────────────────────────────────────

  const executeMove = useCallback(
    async (camId: string, direction: PTZDirection, isPulse: boolean = false): Promise<void> => {
      const isMilestone = providerRef.current?.toLowerCase() === 'milestone';

      if (isMilestone) {
        const result = sendMilestonePtzCommand(
          camId,
          MILESTONE_DIRECTION_MAP[direction],
          speedRef.current
        );
        if (result === 'sent' || result === 'queued') {
          return;
        }
        if (!isPulse) {
          console.warn(
            `[usePTZ] Milestone WebRTC PTZ channel unavailable; falling back to REST API for camera ${camId}`
          );
        }
      }

      await axios.post(`/api/vms/cameras/${camId}/ptz/${direction}`, null, {
        params: { speed: speedRef.current },
      });
    },
    []
  );

  const executeStop = useCallback(
    async (camId: string, reason: string = 'stop'): Promise<void> => {
      const isMilestone = providerRef.current?.toLowerCase() === 'milestone';

      if (isMilestone) {
        const result = sendMilestonePtzCommand(camId, 'stop');
        if (result === 'sent') {
          return;
        }
        console.warn(
          `[usePTZ] Milestone WebRTC PTZ channel unavailable for stop (reason=${reason}); falling back to REST API for camera ${camId}`
        );
      }

      await axios.post(`/api/vms/cameras/${camId}/ptz/stop`);
    },
    []
  );

  const executeZoom = useCallback(
    async (camId: string, direction: ZoomDirection, isPulse: boolean = false): Promise<void> => {
      const isMilestone = providerRef.current?.toLowerCase() === 'milestone';

      if (isMilestone) {
        const result = sendMilestonePtzCommand(
          camId,
          direction === 'in' ? 'zoomIn' : 'zoomOut',
          speedRef.current
        );
        if (result === 'sent' || result === 'queued') {
          return;
        }
        if (!isPulse) {
          console.warn(
            `[usePTZ] Milestone WebRTC PTZ channel unavailable; falling back to REST API for camera ${camId}`
          );
        }
      }

      const endpoint = direction === 'in' ? 'zoom-in' : 'zoom-out';
      await axios.post(`/api/vms/cameras/${camId}/ptz/${endpoint}`, null, {
        params: { speed: speedRef.current },
      });
    },
    []
  );

  const executeZoomStop = useCallback(
    async (camId: string, reason: string = 'zoom-stop'): Promise<void> => {
      const isMilestone = providerRef.current?.toLowerCase() === 'milestone';

      if (isMilestone) {
        const result = sendMilestonePtzCommand(camId, 'stop');
        if (result === 'sent') {
          return;
        }
        console.warn(
          `[usePTZ] Milestone WebRTC PTZ channel unavailable for zoom stop (reason=${reason}); falling back to REST API for camera ${camId}`
        );
      }

      await axios.post(`/api/vms/cameras/${camId}/ptz/zoom-stop`);
    },
    []
  );

  // ── Continuous Press-and-Hold Movement ────────────────────────────────────

  const startContinuousMove = useCallback(
    (direction: PTZDirection, _reason: string = 'pointerdown') => {
      if (!cameraId) return;

      // If already moving in this exact direction, keep holding without restarting
      if (
        activeOpRef.current?.type === 'move' &&
        activeOpRef.current.direction === direction
      ) {
        return;
      }

      // Clear any running pulse timer from previous interaction
      if (pulseIntervalRef.current) {
        clearInterval(pulseIntervalRef.current);
        pulseIntervalRef.current = null;
      }

      const seq = ++seqRef.current;
      const targetCam = cameraId;
      activeOpRef.current = {
        type: 'move',
        direction,
        seq,
      };

      setActiveDirection(direction);
      setActiveZoom(null);
      setIsMoving(true);
      setError(null);

      // Send the initial move command immediately
      isRequestInProgressRef.current = true;
      executeMove(targetCam, direction, false)
        .catch((err) => {
          if (activeOpRef.current?.seq === seq) {
            console.error(`[usePTZ] PTZ move "${direction}" failed for camera ${targetCam}:`, err);
            setError(err instanceof Error ? err.message : 'PTZ move failed');
          }
        })
        .finally(() => {
          isRequestInProgressRef.current = false;
        });

      // Maintain a controlled pulse interval (400ms) for providers/firmwares
      // that require periodic refresh, while avoiding concurrent flooding.
      pulseIntervalRef.current = setInterval(() => {
        if (
          activeOpRef.current?.seq !== seq ||
          activeOpRef.current?.type !== 'move'
        ) {
          if (pulseIntervalRef.current) {
            clearInterval(pulseIntervalRef.current);
            pulseIntervalRef.current = null;
          }
          return;
        }

        if (!isRequestInProgressRef.current) {
          isRequestInProgressRef.current = true;
          executeMove(targetCam, direction, true)
            .catch((err) => {
              if (activeOpRef.current?.seq === seq) {
                console.error(`[usePTZ] PTZ pulse "${direction}" failed for camera ${targetCam}:`, err);
              }
            })
            .finally(() => {
              isRequestInProgressRef.current = false;
            });
        }
      }, 400);
    },
    [cameraId, executeMove]
  );

  const stopContinuousMove = useCallback(
    (reason: string = 'pointerup') => {
      const currentOp = activeOpRef.current;
      if (!currentOp && !activeDirection) {
        return;
      }

      const targetCam = cameraId || cameraRef.current;
      ++seqRef.current; // Invalidate any queued pulses

      if (pulseIntervalRef.current) {
        clearInterval(pulseIntervalRef.current);
        pulseIntervalRef.current = null;
      }

      activeOpRef.current = null;
      setActiveDirection(null);
      setIsMoving(false);

      if (targetCam) {
        executeStop(targetCam, reason).catch((err) => {
          console.error(`[usePTZ] PTZ stop failed for camera ${targetCam}:`, err);
        });
      }
    },
    [cameraId, activeDirection, executeStop]
  );

  // ── Continuous Zoom ───────────────────────────────────────────────────────

  const startContinuousZoom = useCallback(
    (direction: ZoomDirection, _reason: string = 'pointerdown') => {
      if (!cameraId) return;

      if (
        activeOpRef.current?.type === 'zoom' &&
        activeOpRef.current.direction === direction
      ) {
        return;
      }

      if (pulseIntervalRef.current) {
        clearInterval(pulseIntervalRef.current);
        pulseIntervalRef.current = null;
      }

      const seq = ++seqRef.current;
      const targetCam = cameraId;
      activeOpRef.current = {
        type: 'zoom',
        direction,
        seq,
      };

      setActiveZoom(direction);
      setActiveDirection(null);
      setIsMoving(true);
      setError(null);

      isRequestInProgressRef.current = true;
      executeZoom(targetCam, direction, false)
        .catch((err) => {
          if (activeOpRef.current?.seq === seq) {
            console.error(`[usePTZ] PTZ zoom "${direction}" failed for camera ${targetCam}:`, err);
            setError(err instanceof Error ? err.message : 'Zoom command failed');
          }
        })
        .finally(() => {
          isRequestInProgressRef.current = false;
        });

      pulseIntervalRef.current = setInterval(() => {
        if (
          activeOpRef.current?.seq !== seq ||
          activeOpRef.current?.type !== 'zoom'
        ) {
          if (pulseIntervalRef.current) {
            clearInterval(pulseIntervalRef.current);
            pulseIntervalRef.current = null;
          }
          return;
        }

        if (!isRequestInProgressRef.current) {
          isRequestInProgressRef.current = true;
          executeZoom(targetCam, direction, true)
            .catch((err) => {
              if (activeOpRef.current?.seq === seq) {
                console.error(`[usePTZ] PTZ zoom pulse "${direction}" failed for camera ${targetCam}:`, err);
              }
            })
            .finally(() => {
              isRequestInProgressRef.current = false;
            });
        }
      }, 400);
    },
    [cameraId, executeZoom]
  );

  const stopContinuousZoom = useCallback(
    (reason: string = 'pointerup') => {
      const currentOp = activeOpRef.current;
      if (!currentOp && !activeZoom) {
        return;
      }

      const targetCam = cameraId || cameraRef.current;
      ++seqRef.current;

      if (pulseIntervalRef.current) {
        clearInterval(pulseIntervalRef.current);
        pulseIntervalRef.current = null;
      }

      activeOpRef.current = null;
      setActiveZoom(null);
      setIsMoving(false);

      if (targetCam) {
        executeZoomStop(targetCam, reason).catch((err) => {
          console.error(`[usePTZ] PTZ zoom stop failed for camera ${targetCam}:`, err);
        });
      }
    },
    [cameraId, activeZoom, executeZoomStop]
  );

  // ── Discrete Actions (Single step / Home / Presets) ───────────────────────

  const move = useCallback(
    async (direction: PTZDirection) => {
      setLoading(true);
      setError(null);
      try {
        await executeMove(cameraId, direction, false);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'PTZ command failed';
        setError(message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [cameraId, executeMove]
  );

  const stop = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await executeStop(cameraId, 'explicit-stop');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'PTZ stop failed';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [cameraId, executeStop]);

  const zoom = useCallback(
    async (direction: ZoomDirection) => {
      setLoading(true);
      setError(null);
      try {
        await executeZoom(cameraId, direction, false);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Zoom command failed';
        setError(message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [cameraId, executeZoom]
  );

  const zoomStop = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await executeZoomStop(cameraId, 'explicit-zoom-stop');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Zoom stop failed';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [cameraId, executeZoomStop]);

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

  const goToPreset = useCallback(
    async (presetId: string) => {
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
    },
    [cameraId]
  );

  const refreshPresets = useCallback(async () => {
    if (!cameraId) return;
    try {
      const response = await axios.get<PTZPreset[]>(
        `/api/vms/cameras/${cameraId}/ptz/presets`
      );
      setPresets(response.data || []);
    } catch (err) {
      console.error(`[usePTZ] Failed to fetch PTZ presets for camera ${cameraId}:`, err);
      setPresets([]);
    }
  }, [cameraId]);

  const refreshStatus = useCallback(async () => {
    if (!cameraId) return;
    try {
      const response = await axios.get<PTZStatus>(
        `/api/vms/cameras/${cameraId}/ptz/status`
      );
      setStatus(response.data);
    } catch (err) {
      console.error(`[usePTZ] Failed to fetch PTZ status for camera ${cameraId}:`, err);
      setStatus(null);
    }
  }, [cameraId]);

  // Load presets on mount or camera change
  useEffect(() => {
    refreshPresets();
  }, [refreshPresets]);

  // ── Stable Cleanup Handlers ───────────────────────────────────────────────

  // 1. Camera change or component unmount cleanup (ONLY fires when cameraId changes or unmounts)
  useEffect(() => {
    return () => {
      if (pulseIntervalRef.current) {
        clearInterval(pulseIntervalRef.current);
        pulseIntervalRef.current = null;
      }

      if (activeOpRef.current) {
        const targetCam = cameraRef.current;
        const op = activeOpRef.current;
        activeOpRef.current = null;
        if (targetCam) {
          if (op.type === 'move') {
            executeStop(targetCam, 'unmount-cleanup').catch((err) => {
              console.error(`[usePTZ] Unmount stop failed for camera ${targetCam}:`, err);
            });
          } else if (op.type === 'zoom') {
            executeZoomStop(targetCam, 'unmount-cleanup').catch((err) => {
              console.error(`[usePTZ] Unmount zoom stop failed for camera ${targetCam}:`, err);
            });
          }
        }
      }
    };
  }, [cameraId, executeStop, executeZoomStop]);

  // 2. Global Window blur and tab visibility change listeners (stable reference)
  useEffect(() => {
    const handleBlur = () => {
      if (activeOpRef.current) {
        const targetCam = cameraRef.current;
        const op = activeOpRef.current;
        activeOpRef.current = null;

        if (pulseIntervalRef.current) {
          clearInterval(pulseIntervalRef.current);
          pulseIntervalRef.current = null;
        }

        setActiveDirection(null);
        setActiveZoom(null);
        setIsMoving(false);

        if (targetCam) {
          if (op.type === 'move') {
            executeStop(targetCam, 'window-blur').catch((err) => {
              console.error(`[usePTZ] Window blur stop failed for camera ${targetCam}:`, err);
            });
          } else if (op.type === 'zoom') {
            executeZoomStop(targetCam, 'window-blur').catch((err) => {
              console.error(`[usePTZ] Window blur zoom stop failed for camera ${targetCam}:`, err);
            });
          }
        }
      }
    };

    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleBlur);

    return () => {
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleBlur);
    };
  }, [executeStop, executeZoomStop]);

  return {
    startContinuousMove,
    stopContinuousMove,
    startContinuousZoom,
    stopContinuousZoom,
    move,
    stop,
    zoom,
    zoomStop,
    home,
    goToPreset,
    activeDirection,
    activeZoom,
    isMoving,
    presets,
    status,
    loading,
    error,
    refreshPresets,
    refreshStatus,
  };
}

export default usePTZ;

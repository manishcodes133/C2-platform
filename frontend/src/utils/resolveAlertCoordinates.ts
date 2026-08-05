/**
 * resolveAlertCoordinates.ts
 * ==========================
 * Resolves display-ready coordinates for alerts/incidents by looking up
 * the associated camera from the VMS camera store.
 *
 * Rules:
 *   - Never display 0,0 as coordinates.
 *   - If a matching camera has valid lat/lon, use those.
 *   - Otherwise display "Coordinates unavailable".
 */

import { useVmsStore } from "../modules/vms/store/vmsStore";

export interface ResolvedCoordinates {
  lat: number | null;
  lon: number | null;
  display: string;
}

/**
 * Returns true if a coordinate pair is considered invalid/placeholder.
 */
function isInvalidCoord(lat: number | null | undefined, lon: number | null | undefined): boolean {
  if (lat == null || lon == null) return true;
  // Treat exact 0,0 as placeholder/missing
  return lat === 0 && lon === 0;
}

/**
 * Resolve coordinates for an alert/event by looking up the camera.
 *
 * @param opts.lat       – raw latitude from the alert payload
 * @param opts.lon       – raw longitude from the alert payload
 * @param opts.cameraId  – VMS camera UUID (from camera_id field)
 * @param opts.providerCameraId – provider-specific camera ID
 */
export function resolveCoordinates(opts: {
  lat?: number | null;
  lon?: number | null;
  cameraId?: string | null;
  providerCameraId?: string | null;
}): ResolvedCoordinates {
  const { lat, lon, cameraId, providerCameraId } = opts;

  // If alert already has valid coordinates, use them
  if (!isInvalidCoord(lat, lon)) {
    return {
      lat: lat!,
      lon: lon!,
      display: `${lat!.toFixed(6)}, ${lon!.toFixed(6)}`,
    };
  }

  // Try to resolve from VMS camera store
  const store = useVmsStore.getState();
  let camera = cameraId ? store.getCameraById(cameraId) : undefined;
  if (!camera && providerCameraId) {
    camera = store.getCameraByProviderId(providerCameraId);
  }

  if (camera && !isInvalidCoord(camera.lat, camera.lon)) {
    return {
      lat: camera.lat!,
      lon: camera.lon!,
      display: `${camera.lat!.toFixed(6)}, ${camera.lon!.toFixed(6)}`,
    };
  }

  return {
    lat: null,
    lon: null,
    display: "Coordinates unavailable",
  };
}

/**
 * React hook variant – re-renders when the VMS camera store changes.
 */
export function useResolvedCoordinates(opts: {
  lat?: number | null;
  lon?: number | null;
  cameraId?: string | null;
  providerCameraId?: string | null;
}): ResolvedCoordinates {
  // Subscribe to camera list changes
  const cameras = useVmsStore((s) => s.cameras);
  // Re-resolve whenever cameras or input changes
  return resolveCoordinates(opts);
}

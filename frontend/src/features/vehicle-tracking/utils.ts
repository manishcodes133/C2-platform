import { useEffect, useRef } from "react";
import type { AssetRecord } from "../../api/assets";
import type { VehicleRecord } from "../../api/vehicles";

// ─── Status helpers ───────────────────────────────────────────────────────────

export type VehicleStatus = "moving" | "idle" | "offline";

export function getVehicleStatus(v: VehicleRecord): VehicleStatus {
  if (!v.online) return "offline";
  if ((v.speed_kmh ?? 0) > 0) return "moving";
  return "idle";
}

export function getStatusColor(status: VehicleStatus): string {
  switch (status) {
    case "moving":  return "#22C55E";
    case "idle":    return "#FBBF24";
    case "offline": return "#FF4D4F";
  }
}

// ─── Label helpers ────────────────────────────────────────────────────────────

export const VEHICLE_TYPE_LABELS: Record<string, string> = {
  VEHICLE_ARMORED: "Armored",
  VEHICLE_PATROL:  "Patrol",
  VEHICLE_TRUCK:   "Truck",
  VEHICLE_MEDICAL: "Medical",
  VEHICLE_CONVOY:  "Convoy",
};

export function getTypeLabel(type: string): string {
  return VEHICLE_TYPE_LABELS[type] ?? type;
}

export function formatLastSeen(ts: string): string {
  try {
    const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
    if (diff < 60)   return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    return `${Math.floor(diff / 3600)}h ago`;
  } catch {
    return ts;
  }
}

export function formatRefreshTime(d: Date | null): string {
  return d ? d.toLocaleTimeString() : "--";
}

// ─── Filter types ─────────────────────────────────────────────────────────────

export type FilterType =
  | "ALL"
  | "VEHICLE_ARMORED"
  | "VEHICLE_PATROL"
  | "VEHICLE_TRUCK"
  | "VEHICLE_MEDICAL"
  | "VEHICLE_CONVOY";

export const FILTER_OPTIONS: { value: FilterType; label: string }[] = [
  { value: "ALL",             label: "All"     },
  { value: "VEHICLE_ARMORED", label: "Armored" },
  { value: "VEHICLE_PATROL",  label: "Patrol"  },
  { value: "VEHICLE_TRUCK",   label: "Truck"   },
  { value: "VEHICLE_MEDICAL", label: "Medical" },
  { value: "VEHICLE_CONVOY",  label: "Convoy"  },
];

// ─── Vehicle → AssetRecord adapter ───────────────────────────────────────────
//
// MapView accepts AssetRecord[].  We map each live vehicle into that shape so
// the existing map system renders it without any modification to MapView.tsx.

export function mapVehicleToAsset(v: VehicleRecord): AssetRecord {
  // Task 8: vehicles not updated in the last 5 seconds are treated as stale/offline
  const STALE_MS = 5000;
  const isStale = v.updated_at
    ? Date.now() - new Date(v.updated_at).getTime() > STALE_MS
    : !v.online;

  return {
    id:          v.asset_id,
    name:        v.name,
    type:        v.type,
    // ACTIVE = full opacity on map; INACTIVE = 45% opacity (faded)
    status:      isStale ? "INACTIVE" : "ACTIVE",
    latitude:    v.lat,
    longitude:   v.lon,
    bearing_deg: v.heading_deg ?? null,
    height_m:    null,
    range_m:     null,
    fov_deg:     null,
    df_radius_m: null,
    created_at:  v.last_seen ?? null,
  };
}

// ─── Smooth interpolation hook ────────────────────────────────────────────────
//
// Returns a ref-map of interpolated positions keyed by asset_id.
// Callers can read `smoothPositions.current[id]` to get the animated lat/lon.
// We use refs (not state) so interpolation never triggers React re-renders —
// the Leaflet marker is updated imperatively via setLatLng().

export type SmoothPos = { lat: number; lon: number; heading: number };

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
function lerpAngle(a: number, b: number, t: number) {
  const diff = ((b - a + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}

export function useSmoothVehiclePositions(
  vehicles: VehicleRecord[],
  duration = 1000,
): React.MutableRefObject<Record<string, SmoothPos>> {
  const smoothRef = useRef<Record<string, SmoothPos>>({});
  const animRef   = useRef<Record<string, {
    fromLat: number; fromLon: number; fromHeading: number;
    toLat:   number; toLon:   number; toHeading:   number;
    startTime: number; rafId: number;
  }>>({});

  useEffect(() => {
    vehicles.forEach((v) => {
      const id = v.asset_id;
      const current = smoothRef.current[id];

      // First time we see this vehicle — seed without animation
      if (!current) {
        smoothRef.current[id] = { lat: v.lat, lon: v.lon, heading: v.heading_deg ?? 0 };
        return;
      }

      // No movement — skip
      if (current.lat === v.lat && current.lon === v.lon) return;

      const existing = animRef.current[id];
      if (existing) cancelAnimationFrame(existing.rafId);

      const anim = {
        fromLat:   current.lat,
        fromLon:   current.lon,
        fromHeading: current.heading,
        toLat:     v.lat,
        toLon:     v.lon,
        toHeading: v.heading_deg ?? 0,
        startTime: performance.now(),
        rafId:     0,
      };

      const tick = (now: number) => {
        const t = Math.min((now - anim.startTime) / duration, 1);
        const ease = 1 - Math.pow(1 - t, 3); // ease-out cubic
        smoothRef.current[id] = {
          lat:     lerp(anim.fromLat, anim.toLat, ease),
          lon:     lerp(anim.fromLon, anim.toLon, ease),
          heading: lerpAngle(anim.fromHeading, anim.toHeading, ease),
        };
        if (t < 1) anim.rafId = requestAnimationFrame(tick);
      };

      anim.rafId = requestAnimationFrame(tick);
      animRef.current[id] = anim;
    });

    return () => {
      Object.values(animRef.current).forEach((a) => cancelAnimationFrame(a.rafId));
    };
  }, [vehicles, duration]);

  return smoothRef;
}

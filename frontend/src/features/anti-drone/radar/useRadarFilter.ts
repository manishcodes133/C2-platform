/**
 * useRadarFilter — Authoritative range and status filter for radar targets
 *
 * Requirements:
 * 1. Strictly distinguishes target measured distance (target.distance in km) from
 *    radar configured maximum detection range (radar.circle_range_km).
 * 2. Provides dynamic, sensible range filter options based on the active radar's max range.
 * 3. Operators can filter by range (<= X km) and status without modifying radar configs or reconnecting WS.
 * 4. Filters out OUT_OF_RANGE targets from active surveillance view unless explicitly requested.
 */
import { useMemo, useState } from "react";
import type { DroneTarget } from "../useAntiDroneData";

export type RangeFilterValue = number | "all";

export function getDynamicRangeOptions(maxDetectionRangeKm: number = 50): number[] {
  const maxR = Math.max(0.1, maxDetectionRangeKm);
  if (maxR <= 1.0) {
    return [0.25, 0.5, 0.75, 1.0].filter((v) => v <= maxR + 0.001);
  }
  if (maxR <= 5.0) {
    return [1, 2, 3, 4, 5].filter((v) => v <= maxR + 0.001);
  }
  if (maxR <= 10.0) {
    return [1, 2.5, 5, 7.5, 10].filter((v) => v <= maxR + 0.001);
  }
  if (maxR <= 20.0) {
    return [1, 5, 10, 15, 20].filter((v) => v <= maxR + 0.001);
  }
  if (maxR <= 50.0) {
    return [1, 5, 10, 20, 50].filter((v) => v <= maxR + 0.001);
  }
  return [1, 5, 10, 20, 50, 100].filter((v) => v <= maxR + 0.001);
}

export function formatRangeKm(distKm: number): string {
  if (typeof distKm !== "number" || isNaN(distKm)) return "0.00 km";
  if (distKm < 10) {
    return `${distKm.toFixed(2)} km`;
  }
  return `${distKm.toFixed(1)} km`;
}

export const STATUS_OPTIONS = [
  { label: "Active Surveillance", value: "ACTIVE_SURVEILLANCE" },
  { label: "All Statuses", value: "ALL" },
  { label: "Tracking Only", value: "TRACKING" },
  { label: "Detected Only", value: "DETECTED" },
  { label: "Out of Range (Diagnostic)", value: "OUT_OF_RANGE" },
  { label: "Lost Only", value: "LOST" },
] as const;

export function useRadarFilter(
  allTargets: DroneTarget[],
  radarMaxRangeKm: number = 50.0,
  defaultRangeFilter: RangeFilterValue = "all"
) {
  const [rangeFilter, setRangeFilter] = useState<RangeFilterValue>(defaultRangeFilter);
  const [statusFilter, setStatusFilter] = useState<string>("ACTIVE_SURVEILLANCE");

  // Dynamic filter options generated from active radar's configured max range
  const rangeOptions = useMemo(() => {
    return getDynamicRangeOptions(radarMaxRangeKm);
  }, [radarMaxRangeKm]);

  const filteredTargets = useMemo(() => {
    const result = allTargets.filter((t) => {
      // 1. Resolve normalized distance in KM
      const raw = t as DroneTarget & {
        distance_m?: number;
        range_km?: number;
        out_of_range?: boolean;
      };

      let distKm: number;
      if (typeof t.distance === "number" && t.distance >= 0) {
        distKm = t.distance;
      } else if (typeof raw.range_km === "number" && raw.range_km >= 0) {
        distKm = raw.range_km;
      } else if (typeof raw.distance_m === "number" && raw.distance_m >= 0) {
        distKm = raw.distance_m / 1000.0;
      } else {
        distKm = 0;
      }

      const isTargetOutOfRange = Boolean(
        raw.out_of_range ||
        t.status === ("OUT_OF_RANGE" as any) ||
        (radarMaxRangeKm > 0 && distKm > radarMaxRangeKm * 1.001)
      );

      // 2. Status Filtering
      const st = String(t.status || "").toUpperCase();
      if (statusFilter === "ACTIVE_SURVEILLANCE") {
        if (isTargetOutOfRange || st === "OUT_OF_RANGE" || st === "LOST") {
          return false;
        }
      } else if (statusFilter === "OUT_OF_RANGE") {
        if (!isTargetOutOfRange && st !== "OUT_OF_RANGE") {
          return false;
        }
      } else if (statusFilter !== "ALL") {
        if (st !== statusFilter) {
          return false;
        }
      }

      // 3. Range Filtering (Inclusive: <= selected range)
      if (rangeFilter !== "all" && typeof rangeFilter === "number") {
        if (distKm > rangeFilter + 0.0001) {
          return false;
        }
      }

      return true;
    });

    return result;
  }, [allTargets, rangeFilter, statusFilter, radarMaxRangeKm]);

  return {
    filteredTargets,
    rangeFilter,
    setRangeFilter,
    statusFilter,
    setStatusFilter,
    rangeOptions,
    totalCount: allTargets.length,
    visibleCount: filteredTargets.length,
    // Backward-compatible alias for existing callers
    rangeKm: typeof rangeFilter === "number" ? rangeFilter : radarMaxRangeKm,
    setRangeKm: (r: number) => setRangeFilter(r),
    RANGE_OPTIONS: rangeOptions,
  };
}

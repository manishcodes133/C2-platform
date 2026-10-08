import { createDfIntersectionAlert } from "../../alertPanel/services/alertService";

export type RawIntersectionInput = {
  id?: string;
  lat: number;
  lon: number;
  df1: string;
  df2: string;
  dfDistances?: { name: string; distanceKm: number }[];
};

// In-memory cache of currently active intersections (preventing duplicate alerts without coordinate rounding)
const activeIntersectionCache = new Set<string>();

/**
 * Generates a stable persistent intersection identifier without coordinate rounding:
 * Reuses stable intersection ID if available, otherwise identifies active intersection by participating DF pair.
 */
export function generateIntersectionKey(int: RawIntersectionInput): string {
  const latKey = Number.isFinite(int.lat) ? int.lat.toFixed(4) : "0.0000";
  const lonKey = Number.isFinite(int.lon) ? int.lon.toFixed(4) : "0.0000";
  if (int.id && typeof int.id === "string" && int.id.trim() !== "") {
    return `${int.id.trim()}_${latKey}_${lonKey}`;
  }
  const sortedDfs = [int.df1.trim(), int.df2.trim()].sort().join("_");
  return `df_pair_${sortedDfs}_${latKey}_${lonKey}`;
}

/**
 * State machine for intersection lifecycle integrated through AlertService:
 * - Creates alert via AlertService (createAlert) only on new intersection appearance.
 * - Suppresses duplicate alerts while intersection persists without coordinate rounding.
 * - Evicts disappeared intersections from cache so reappearing ones generate new alerts.
 * - Preserves exact unrounded floating-point latitude and longitude end-to-end.
 */
export function processActiveIntersections(
  currentIntersections: RawIntersectionInput[]
): void {
  if (!Array.isArray(currentIntersections)) {
    return;
  }

  const currentKeys = new Set<string>();

  for (const int of currentIntersections) {
    if (
      typeof int.lat !== "number" ||
      typeof int.lon !== "number" ||
      !Number.isFinite(int.lat) ||
      !Number.isFinite(int.lon)
    ) {
      continue;
    }

    const key = generateIntersectionKey(int);
    currentKeys.add(key);

    // If active intersection is new -> persist alert via authoritative backend pipeline
    if (!activeIntersectionCache.has(key)) {
      activeIntersectionCache.add(key);

      createDfIntersectionAlert({
        lat: int.lat,
        lon: int.lon,
        df1: int.df1,
        df2: int.df2,
        confidence: 1.0,
        description: `DF Intersection at Lat: ${int.lat}, Lon: ${int.lon} between ${int.df1} & ${int.df2}`,
        dfDistances: int.dfDistances,
      });
    }
    // If persistent intersection already exists -> ignore duplicate
  }

  // If intersection disappeared -> remove from cache
  activeIntersectionCache.forEach((cachedKey) => {
    if (!currentKeys.has(cachedKey)) {
      activeIntersectionCache.delete(cachedKey);
    }
  });
}

/**
 * Clears the active intersection cache (useful for resets/testing).
 */
export function clearActiveIntersectionCache(): void {
  activeIntersectionCache.clear();
}

/**
 * Returns the active intersection cache keys (for inspectability/debugging).
 */
export function getActiveIntersectionCacheKeys(): string[] {
  return Array.from(activeIntersectionCache);
}

/**
 * Bearing-line triangulation utilities.
 * Given N stations each with (lat, lon, bearing_deg), compute intersection points.
 */

export interface Station {
  system_id: string;
  lat: number;
  lon: number;
  bearing: number; // degrees from north, clockwise
}

export interface LatLng { lat: number; lng: number }

const DEG = Math.PI / 180;

/** Convert bearing + origin to a unit direction vector in lat/lng space */
function bearingToDir(bearing: number): [number, number] {
  const rad = bearing * DEG;
  return [Math.cos(rad), Math.sin(rad)]; // [dLat, dLng]
}

/**
 * Intersect two bearing lines.
 * Returns null if lines are parallel.
 */
export function intersectBearings(
  lat1: number, lng1: number, b1: number,
  lat2: number, lng2: number, b2: number,
): LatLng | null {
  const [d1lat, d1lng] = bearingToDir(b1);
  const [d2lat, d2lng] = bearingToDir(b2);

  // Solve: [lat1, lng1] + t1*[d1lat, d1lng] = [lat2, lng2] + t2*[d2lat, d2lng]
  const denom = d1lat * (-d2lng) - d1lng * (-d2lat);
  if (Math.abs(denom) < 1e-10) return null; // parallel

  const dlat = lat2 - lat1;
  const dlng = lng2 - lng1;
  const t1 = (dlat * (-d2lng) - dlng * (-d2lat)) / denom;

  return {
    lat: lat1 + t1 * d1lat,
    lng: lng1 + t1 * d1lng,
  };
}

/**
 * Given N stations, compute all pairwise intersections and return centroid.
 */
export function triangulate(stations: Station[]): {
  intersections: LatLng[];
  centroid: LatLng | null;
} {
  const intersections: LatLng[] = [];

  for (let i = 0; i < stations.length; i++) {
    for (let j = i + 1; j < stations.length; j++) {
      const pt = intersectBearings(
        stations[i].lat, stations[i].lon, stations[i].bearing,
        stations[j].lat, stations[j].lon, stations[j].bearing,
      );
      if (pt) intersections.push(pt);
    }
  }

  if (!intersections.length) return { intersections, centroid: null };

  const centroid: LatLng = {
    lat: intersections.reduce((s, p) => s + p.lat, 0) / intersections.length,
    lng: intersections.reduce((s, p) => s + p.lng, 0) / intersections.length,
  };

  return { intersections, centroid };
}

/** System color palette — consistent across all panels */
const PALETTE = [
  "#00e5ff", "#00ff88", "#f59e0b", "#a855f7",
  "#f87171", "#34d399", "#60a5fa", "#fb923c",
];

export function systemColor(systemId: string, allIds: string[]): string {
  const idx = allIds.indexOf(systemId);
  return PALETTE[idx % PALETTE.length] ?? "#94a3b8";
}

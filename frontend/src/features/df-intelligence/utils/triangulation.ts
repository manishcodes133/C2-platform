/**
 * Geodesic bearing-line triangulation utilities.
 * Uses spherical-earth intersection math (Vincenty-style) for accuracy.
 */

export interface Station {
  system_id: string;
  lat: number;
  lon: number;
  bearing: number; // degrees from north, clockwise
}

export interface LatLng { lat: number; lng: number }

const R = 6371; // Earth radius km

/**
 * Compute a point at `distance` km from (lat, lon) along `bearing` degrees.
 * Returns [[startLat, startLon], [endLat, endLon]] — ready for L.polyline.
 */
export function getBearingLine(
  lat: number, lon: number, bearing: number, distance = 150,
): [[number, number], [number, number]] {
  const brng = (bearing * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lon1 = (lon * Math.PI) / 180;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(distance / R) +
    Math.cos(lat1) * Math.sin(distance / R) * Math.cos(brng),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(distance / R) * Math.cos(lat1),
      Math.cos(distance / R) - Math.sin(lat1) * Math.sin(lat2),
    );

  return [
    [lat, lon],
    [(lat2 * 180) / Math.PI, (lon2 * 180) / Math.PI],
  ];
}

/**
 * Spherical-earth intersection of two bearing lines.
 * Based on the aviation formula by Ed Williams.
 * Returns null if lines are parallel or ambiguous.
 */
export function getIntersection(
  p1: { lat: number; lon: number }, brng1: number,
  p2: { lat: number; lon: number }, brng2: number,
): LatLng | null {
  const lat1 = (p1.lat * Math.PI) / 180;
  const lon1 = (p1.lon * Math.PI) / 180;
  const lat2 = (p2.lat * Math.PI) / 180;
  const lon2 = (p2.lon * Math.PI) / 180;
  const θ13 = (brng1 * Math.PI) / 180;
  const θ23 = (brng2 * Math.PI) / 180;

  const dLat = lat2 - lat1;
  const dLon = lon2 - lon1;

  const dist12 =
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2,
      ),
    );

  if (dist12 < 1e-10) return null;

  const θa = Math.acos(
    (Math.sin(lat2) - Math.sin(lat1) * Math.cos(dist12)) /
    (Math.sin(dist12) * Math.cos(lat1)),
  );
  const θb = Math.acos(
    (Math.sin(lat1) - Math.sin(lat2) * Math.cos(dist12)) /
    (Math.sin(dist12) * Math.cos(lat2)),
  );

  let θ12: number, θ21: number;
  if (Math.sin(lon2 - lon1) > 0) {
    θ12 = θa;
    θ21 = 2 * Math.PI - θb;
  } else {
    θ12 = 2 * Math.PI - θa;
    θ21 = θb;
  }

  const α1 = ((θ13 - θ12 + Math.PI) % (2 * Math.PI)) - Math.PI;
  const α2 = ((θ21 - θ23 + Math.PI) % (2 * Math.PI)) - Math.PI;

  if (Math.abs(Math.sin(α1)) < 1e-10 && Math.abs(Math.sin(α2)) < 1e-10) return null;
  if (Math.sin(α1) * Math.sin(α2) < 0) return null; // ambiguous intersection

  const α3 = Math.acos(
    -Math.cos(α1) * Math.cos(α2) +
    Math.sin(α1) * Math.sin(α2) * Math.cos(dist12),
  );
  const dist13 = Math.atan2(
    Math.sin(dist12) * Math.sin(α1) * Math.sin(α2),
    Math.cos(α2) + Math.cos(α1) * Math.cos(α3),
  );

  const lat3 = Math.asin(
    Math.sin(lat1) * Math.cos(dist13) +
    Math.cos(lat1) * Math.sin(dist13) * Math.cos(θ13),
  );
  const dLon13 = Math.atan2(
    Math.sin(θ13) * Math.sin(dist13) * Math.cos(lat1),
    Math.cos(dist13) - Math.sin(lat1) * Math.sin(lat3),
  );
  const lon3 = lon1 + dLon13;

  const resLat = (lat3 * 180) / Math.PI;
  const resLon = (lon3 * 180) / Math.PI;

  if (isNaN(resLat) || isNaN(resLon)) return null;
  return { lat: resLat, lng: resLon };
}

/**
 * Given N stations with valid bearings, compute all pairwise intersections
 * and return them plus the weighted centroid.
 */
export function triangulate(stations: Station[]): {
  intersections: LatLng[];
  centroid: LatLng | null;
} {
  const intersections: LatLng[] = [];

  for (let i = 0; i < stations.length; i++) {
    for (let j = i + 1; j < stations.length; j++) {
      const pt = getIntersection(
        { lat: stations[i].lat, lon: stations[i].lon }, stations[i].bearing,
        { lat: stations[j].lat, lon: stations[j].lon }, stations[j].bearing,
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

/** Fixed colors per known system ID; fallback palette for unknowns */
const FIXED_COLORS: Record<string, string> = {
  "5507": "#ef4444",  // red
  "5508": "#00e5ff",  // cyan
  "5509": "#00ff88",  // green
};

const PALETTE = ["#f59e0b", "#a855f7", "#34d399", "#60a5fa", "#fb923c"];

export function systemColor(systemId: string, allIds: string[]): string {
  if (FIXED_COLORS[systemId]) return FIXED_COLORS[systemId];
  const unknowns = allIds.filter((id) => !FIXED_COLORS[id]);
  const idx = unknowns.indexOf(systemId);
  return PALETTE[idx % PALETTE.length] ?? "#94a3b8";
}

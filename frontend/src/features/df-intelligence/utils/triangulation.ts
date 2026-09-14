/**
 * Geodesic bearing-line triangulation utilities.
 * Uses spherical-earth intersection math (Vincenty-style) for accuracy.
 */
import L from "leaflet";

export interface Station {
  system_id: string;
  lat: number;
  lon: number;
  bearing: number; // degrees from north, clockwise
  power?: number;
}

export interface LatLng { lat: number; lng: number }

export interface DfMeasurement {
  systemId: string;
  lat: number;
  lon: number;
  bearing: number;
  power?: number;
  snr?: number;
  confidence?: number;
}

export interface DfIntersection extends LatLng {
  weight: number;
  sourceSystemIds: [string, string];
}

export interface DfProbabilityEllipse {
  center: LatLng;
  semiMajorAxisM: number;
  semiMinorAxisM: number;
  rotationDeg: number;
  polygon: LatLng[];
  confidenceLevel: number;
}

export interface DfHeatCell {
  lat: number;
  lng: number;
  density: number;
}

export interface DfTriangulationEstimate {
  intersections: DfIntersection[];
  centroid: LatLng | null;
  ellipse: DfProbabilityEllipse | null;
  heatmap: DfHeatCell[];
  warning: string | null;
}

export interface DfTriangulationOptions {
  parallelAngleThresholdDeg: number;
  maxIntersectionDistanceM: number;
  heatmapGridSize: number;
  heatmapCellSizeM: number;
  confidenceLevel: number;
}

type LocalPoint = {
  x: number;
  y: number;
};

type LocalFrame = {
  originLat: number;
  originLon: number;
};

const R = 6371; // Earth radius km
const EARTH_RADIUS_M = 6_371_000;
const HEATMAP_MIN_DENSITY = 0.06;

export const DF_TRIANGULATION_DEVICE_IDS = ["5507", "5508", "5509"] as const;

const DEFAULT_TRIANGULATION_OPTIONS: DfTriangulationOptions = {
  parallelAngleThresholdDeg: 5,
  maxIntersectionDistanceM: 100_000,
  heatmapGridSize: 13,
  heatmapCellSizeM: 180,
  confidenceLevel: 0.95,
};

function toRadians(value: number) {
  return (value * Math.PI) / 180;
}

function toDegrees(value: number) {
  return (value * 180) / Math.PI;
}

export function normalizeBearing(value: number) {
  const normalized = value % 360;
  return normalized < 0 ? normalized + 360 : normalized;
}

function normalizeAngleDelta(value: number) {
  return ((value + 180) % 360 + 360) % 360 - 180;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function measurementConfidenceFromSignal(power?: number, snr?: number) {
  const powerScore = typeof power === "number" && !Number.isNaN(power)
    ? clamp((power + 110) / 45, 0.15, 1)
    : 0.45;
  const snrScore = typeof snr === "number" && !Number.isNaN(snr)
    ? clamp(snr / 30, 0.15, 1)
    : 0.45;
  return Number(clamp(powerScore * 0.45 + snrScore * 0.55, 0.15, 0.99).toFixed(3));
}

function buildLocalFrame(points: LatLng[]): LocalFrame {
  const count = Math.max(points.length, 1);
  return {
    originLat: points.reduce((sum, point) => sum + point.lat, 0) / count,
    originLon: points.reduce((sum, point) => sum + point.lng, 0) / count,
  };
}

function toLocalPoint(point: LatLng, frame: LocalFrame): LocalPoint {
  const lat0 = toRadians(frame.originLat);
  const dLat = toRadians(point.lat - frame.originLat);
  const dLon = toRadians(point.lng - frame.originLon);

  return {
    x: EARTH_RADIUS_M * Math.cos(lat0) * dLon,
    y: EARTH_RADIUS_M * dLat,
  };
}

function fromLocalPoint(point: LocalPoint, frame: LocalFrame): LatLng {
  const lat0 = toRadians(frame.originLat);
  return {
    lat: frame.originLat + toDegrees(point.y / EARTH_RADIUS_M),
    lng: frame.originLon + toDegrees(point.x / (EARTH_RADIUS_M * Math.cos(lat0))),
  };
}

function bearingFromTo(from: LatLng, to: LatLng) {
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const deltaLon = toRadians(to.lng - from.lng);

  const y = Math.sin(deltaLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLon);

  return normalizeBearing(toDegrees(Math.atan2(y, x)));
}

function estimateCentroid(points: DfIntersection[]): LatLng | null {
  if (points.length === 0) {
    return null;
  }

  let weightSum = 0;
  let latSum = 0;
  let lngSum = 0;

  for (const point of points) {
    const weight = Math.max(0.01, point.weight);
    weightSum += weight;
    latSum += point.lat * weight;
    lngSum += point.lng * weight;
  }

  return {
    lat: latSum / weightSum,
    lng: lngSum / weightSum,
  };
}

function intersectMeasurements(
  left: DfMeasurement,
  right: DfMeasurement,
  frame: LocalFrame,
  options: DfTriangulationOptions,
): DfIntersection | null {
  const angularSeparation = Math.abs(normalizeAngleDelta(left.bearing - right.bearing));
  if (
    angularSeparation < options.parallelAngleThresholdDeg ||
    Math.abs(180 - angularSeparation) < options.parallelAngleThresholdDeg
  ) {
    return null;
  }

  const leftOrigin = toLocalPoint({ lat: left.lat, lng: left.lon }, frame);
  const rightOrigin = toLocalPoint({ lat: right.lat, lng: right.lon }, frame);
  const leftBearing = toRadians(left.bearing);
  const rightBearing = toRadians(right.bearing);
  const leftVector = { x: Math.sin(leftBearing), y: Math.cos(leftBearing) };
  const rightVector = { x: Math.sin(rightBearing), y: Math.cos(rightBearing) };
  const cross = leftVector.x * rightVector.y - leftVector.y * rightVector.x;

  if (Math.abs(cross) < 1e-6) {
    return null;
  }

  const dx = rightOrigin.x - leftOrigin.x;
  const dy = rightOrigin.y - leftOrigin.y;
  const leftScale = (dx * rightVector.y - dy * rightVector.x) / cross;
  const rightScale = (dx * leftVector.y - dy * leftVector.x) / cross;

  if (leftScale < 0 || rightScale < 0) {
    return null;
  }

  if (leftScale > options.maxIntersectionDistanceM || rightScale > options.maxIntersectionDistanceM) {
    return null;
  }

  const intersection = {
    x: leftOrigin.x + leftScale * leftVector.x,
    y: leftOrigin.y + leftScale * leftVector.y,
  };

  const geoPoint = fromLocalPoint(intersection, frame);
  return {
    lat: geoPoint.lat,
    lng: geoPoint.lng,
    weight: Math.max(0.15, ((left.confidence ?? 0.5) + (right.confidence ?? 0.5)) / 2),
    sourceSystemIds: [left.systemId, right.systemId],
  };
}

function buildProbabilityEllipse(
  intersections: DfIntersection[],
  frame: LocalFrame,
  confidenceLevel: number,
): DfProbabilityEllipse | null {
  if (intersections.length < 2) {
    return null;
  }

  const centroid = estimateCentroid(intersections);
  if (!centroid) {
    return null;
  }

  const centerLocal = toLocalPoint(centroid, frame);
  const localPoints = intersections.map((point) => toLocalPoint(point, frame));

  let sxx = 0;
  let syy = 0;
  let sxy = 0;

  for (const point of localPoints) {
    const dx = point.x - centerLocal.x;
    const dy = point.y - centerLocal.y;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  const sampleCount = Math.max(localPoints.length - 1, 1);
  sxx /= sampleCount;
  syy /= sampleCount;
  sxy /= sampleCount;

  const trace = sxx + syy;
  const determinant = sxx * syy - sxy * sxy;
  const root = Math.sqrt(Math.max(0, trace * trace * 0.25 - determinant));
  const lambda1 = trace * 0.5 + root;
  const lambda2 = trace * 0.5 - root;
  const rotationRad = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const scale = Math.sqrt(5.991);
  const semiMajorAxisM = Math.sqrt(Math.max(lambda1, 0)) * scale;
  const semiMinorAxisM = Math.sqrt(Math.max(lambda2, 0)) * scale;
  const polygon: LatLng[] = [];

  for (let index = 0; index < 40; index += 1) {
    const t = (2 * Math.PI * index) / 40;
    const ellipseX = semiMajorAxisM * Math.cos(t);
    const ellipseY = semiMinorAxisM * Math.sin(t);
    const rotatedX = ellipseX * Math.cos(rotationRad) - ellipseY * Math.sin(rotationRad);
    const rotatedY = ellipseX * Math.sin(rotationRad) + ellipseY * Math.cos(rotationRad);
    polygon.push(
      fromLocalPoint(
        {
          x: centerLocal.x + rotatedX,
          y: centerLocal.y + rotatedY,
        },
        frame,
      ),
    );
  }

  return {
    center: centroid,
    semiMajorAxisM,
    semiMinorAxisM,
    rotationDeg: toDegrees(rotationRad),
    polygon,
    confidenceLevel,
  };
}

function buildHeatmap(
  measurements: DfMeasurement[],
  centroid: LatLng | null,
  frame: LocalFrame,
  options: DfTriangulationOptions,
): DfHeatCell[] {
  if (measurements.length === 0) {
    return [];
  }

  const anchor = centroid ?? {
    lat: measurements.reduce((sum, measurement) => sum + measurement.lat, 0) / measurements.length,
    lng: measurements.reduce((sum, measurement) => sum + measurement.lon, 0) / measurements.length,
  };

  const anchorLocal = toLocalPoint(anchor, frame);
  const halfGrid = Math.max(1, Math.floor(options.heatmapGridSize / 2));
  const weightedCells: Array<DfHeatCell & { rawDensity: number }> = [];
  let maxDensity = 0;

  for (let yIndex = -halfGrid; yIndex <= halfGrid; yIndex += 1) {
    for (let xIndex = -halfGrid; xIndex <= halfGrid; xIndex += 1) {
      const sampleLocal = {
        x: anchorLocal.x + xIndex * options.heatmapCellSizeM,
        y: anchorLocal.y + yIndex * options.heatmapCellSizeM,
      };
      const sampleGeo = fromLocalPoint(sampleLocal, frame);

      let residualScore = 0;
      for (const measurement of measurements) {
        const expectedBearing = bearingFromTo({ lat: measurement.lat, lng: measurement.lon }, sampleGeo);
        const bearingDelta = normalizeAngleDelta(expectedBearing - measurement.bearing);
        const sigma = Math.max(0.75, 14 - ((measurement.snr ?? 0) * 0.35 + ((measurement.confidence ?? 0.5) * 4)));
        residualScore += Math.pow(bearingDelta / sigma, 2);
      }

      const rawDensity = Math.exp(-0.5 * residualScore);
      maxDensity = Math.max(maxDensity, rawDensity);
      weightedCells.push({
        lat: Number(sampleGeo.lat.toFixed(6)),
        lng: Number(sampleGeo.lng.toFixed(6)),
        density: 0,
        rawDensity,
      });
    }
  }

  if (maxDensity <= 0) {
    return [];
  }

  return weightedCells
    .map((cell) => ({
      lat: cell.lat,
      lng: cell.lng,
      density: Number((cell.rawDensity / maxDensity).toFixed(4)),
    }))
    .filter((cell) => cell.density >= HEATMAP_MIN_DENSITY);
}

export function solveDfTriangulation(
  measurements: DfMeasurement[],
  overrides?: Partial<DfTriangulationOptions>,
): DfTriangulationEstimate {
  const options = { ...DEFAULT_TRIANGULATION_OPTIONS, ...overrides };
  if (measurements.length < 2) {
    return {
      intersections: [],
      centroid: null,
      ellipse: null,
      heatmap: [],
      warning: "At least two DF devices with valid DOA are required.",
    };
  }

  const frame = buildLocalFrame(measurements.map((measurement) => ({ lat: measurement.lat, lng: measurement.lon })));
  const intersections: DfIntersection[] = [];

  for (let leftIndex = 0; leftIndex < measurements.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < measurements.length; rightIndex += 1) {
      const intersection = intersectMeasurements(measurements[leftIndex], measurements[rightIndex], frame, options);
      if (intersection) {
        intersections.push(intersection);
      }
    }
  }

  const centroid = estimateCentroid(intersections);
  const ellipse = buildProbabilityEllipse(intersections, frame, options.confidenceLevel);
  const heatmap = buildHeatmap(measurements, centroid, frame, options);

  let warning: string | null = null;
  if (intersections.length === 0) {
    warning = "Bearing geometry is weak. No valid forward intersections were produced.";
  } else if (!ellipse) {
    warning = "Centroid available but the uncertainty ellipse could not be derived.";
  }

  return {
    intersections,
    centroid,
    ellipse,
    heatmap,
    warning,
  };
}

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
  const estimate = solveDfTriangulation(
    stations.map((station) => ({
      systemId: station.system_id,
      lat: station.lat,
      lon: station.lon,
      bearing: station.bearing,
      confidence: 0.5,
    })),
  );

  return {
    intersections: estimate.intersections.map((point) => ({ lat: point.lat, lng: point.lng })),
    centroid: estimate.centroid,
  };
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

/**
 * Exact geometric intersection resolver for DF bearing lines rendered on Leaflet maps.
 */
export function computeBearingLineIntersections(
  stations: Station[],
  lineLengthKm = 150,
): {
  intersections: LatLng[];
  triangle: LatLng[];
  centroid: LatLng | null;
} {
  const validStations = stations.filter(
    (st) =>
      Number.isFinite(st.lat) &&
      Number.isFinite(st.lon) &&
      typeof st.bearing === "number" &&
      !isNaN(st.bearing) &&
      Number.isFinite(st.bearing),
  );

  if (validStations.length < 2) {
    return { intersections: [], triangle: [], centroid: null };
  }

  // 1. Compute exact geographic endpoints using the same function as the line renderer
  const segments = validStations.map((st) => {
    const coords = getBearingLine(st.lat, st.lon, st.bearing, lineLengthKm);
    const startLatLng = L.latLng(coords[0][0], coords[0][1]);
    const endLatLng = L.latLng(coords[1][0], coords[1][1]);
    const startProj = L.CRS.EPSG3857.project(startLatLng);
    const endProj = L.CRS.EPSG3857.project(endLatLng);
    return {
      station: st,
      startProj,
      endProj,
      dx: endProj.x - startProj.x,
      dy: endProj.y - startProj.y,
    };
  });

  // Helper to intersect two projected segments: returns LatLng | null
  const intersectSegments = (
    segA: (typeof segments)[0],
    segB: (typeof segments)[0],
  ): LatLng | null => {
    const det = segA.dx * segB.dy - segA.dy * segB.dx;
    if (Math.abs(det) < 1e-6) return null; // parallel or near-parallel

    const dx0 = segB.startProj.x - segA.startProj.x;
    const dy0 = segB.startProj.y - segA.startProj.y;

    const t = (dx0 * segB.dy - dy0 * segB.dx) / det;
    const u = (dx0 * segA.dy - dy0 * segA.dx) / det;

    // Constraint 2: Must be a forward intersection on the ACTUAL rendered segment [0, 1]
    if (t < -0.001 || t > 1.001 || u < -0.001 || u > 1.001) {
      return null;
    }

    const intX = segA.startProj.x + t * segA.dx;
    const intY = segA.startProj.y + t * segA.dy;

    const unprojected = L.CRS.EPSG3857.unproject(L.point(intX, intY));
    if (
      !Number.isFinite(unprojected.lat) ||
      !Number.isFinite(unprojected.lng) ||
      isNaN(unprojected.lat) ||
      isNaN(unprojected.lng)
    ) {
      return null;
    }

    return { lat: unprojected.lat, lng: unprojected.lng };
  };

  // For 3 stations: produce the 3 pairwise intersections in stable cyclic order
  if (segments.length === 3) {
    const p01 = intersectSegments(segments[0], segments[1]); // on Line 0 & Line 1
    const p12 = intersectSegments(segments[1], segments[2]); // on Line 1 & Line 2
    const p20 = intersectSegments(segments[2], segments[0]); // on Line 2 & Line 0

    const intersections: LatLng[] = [];
    if (p01) intersections.push(p01);
    if (p12) intersections.push(p12);
    if (p20) intersections.push(p20);

    let triangle: LatLng[] = [];
    if (p01 && p12 && p20) {
      // Cyclic order: p01 -> p12 -> p20
      // p01 to p12 lies on Line 1
      // p12 to p20 lies on Line 2
      // p20 to p01 lies on Line 0
      triangle = [p01, p12, p20];
    }

    const centroid =
      intersections.length > 0
        ? {
          lat:
            intersections.reduce((sum, p) => sum + p.lat, 0) /
            intersections.length,
          lng:
            intersections.reduce((sum, p) => sum + p.lng, 0) /
            intersections.length,
        }
        : null;

    return { intersections, triangle, centroid };
  }

  // General case (2 stations or 4+ stations):
  const pairwiseIntersections: LatLng[] = [];
  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j < segments.length; j++) {
      const pt = intersectSegments(segments[i], segments[j]);
      if (pt) {
        pairwiseIntersections.push(pt);
      }
    }
  }

  const centroid =
    pairwiseIntersections.length > 0
      ? {
        lat:
          pairwiseIntersections.reduce((sum, p) => sum + p.lat, 0) /
          pairwiseIntersections.length,
        lng:
          pairwiseIntersections.reduce((sum, p) => sum + p.lng, 0) /
          pairwiseIntersections.length,
      }
      : null;

  return {
    intersections: pairwiseIntersections,
    triangle: pairwiseIntersections.length === 3 ? pairwiseIntersections : [],
    centroid,
  };
}


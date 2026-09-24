/**
 * DF Intelligence — Step 10: Position Uncertainty & Quality Utility Functions
 * ===========================================================================
 * Provides geodetic error ellipse coordinate generation in Leaflet [lat, lon] format,
 * True North orientation transformation, and styling helpers for confidence levels and quality.
 */

export interface EllipseCoordinatesOptions {
  centerLat: number;
  centerLon: number;
  majorM: number;
  minorM: number;
  orientationDeg: number; // Clockwise from True North in [0, 180)
  numPoints?: number;
}

/**
 * Generate a sequence of WGS84 coordinates [latitude, longitude] representing a rotated
 * confidence ellipse centered at [centerLat, centerLon].
 * 
 * Orientation convention:
 *   orientationDeg is measured CLOCKWISE FROM TRUE NORTH in [0, 180).
 *   0°   = Major axis aligned North-South
 *   90°  = Major axis aligned East-West
 * 
 * Uses local metric tangent plane with Earth radius R = 6,371,000 meters.
 * The returned array forms a closed loop (last point equals first point).
 */
export function generateEllipseCoordinates({
  centerLat,
  centerLon,
  majorM,
  minorM,
  orientationDeg,
  numPoints = 48,
}: EllipseCoordinatesOptions): [number, number][] {
  if (majorM <= 0 || minorM <= 0 || isNaN(centerLat) || isNaN(centerLon)) {
    return [[centerLat, centerLon]];
  }

  const R_EARTH = 6371000.0;
  const lat0Rad = (centerLat * Math.PI) / 180.0;
  const cosLat0 = Math.cos(lat0Rad);
  const phiRad = (orientationDeg * Math.PI) / 180.0;
  const sinPhi = Math.sin(phiRad);
  const cosPhi = Math.cos(phiRad);

  const points: [number, number][] = [];

  for (let i = 0; i < numPoints; i++) {
    const theta = (2.0 * Math.PI * i) / numPoints;
    // Local ellipse coordinates: x along major axis, y along minor axis
    const xLoc = majorM * Math.cos(theta);
    const yLoc = minorM * Math.sin(theta);

    // Rotate into East-North metric tangent plane:
    // Delta East  = xLoc * sin(phi) + yLoc * cos(phi)
    // Delta North = xLoc * cos(phi) - yLoc * sin(phi)
    const deltaE = xLoc * sinPhi + yLoc * cosPhi;
    const deltaN = xLoc * cosPhi - yLoc * sinPhi;

    // Project metric offsets to WGS84 latitude and longitude
    const ptLat = centerLat + (deltaN / R_EARTH) * (180.0 / Math.PI);
    const ptLon = centerLon + (deltaE / (R_EARTH * cosLat0)) * (180.0 / Math.PI);

    points.push([Number(ptLat.toFixed(7)), Number(ptLon.toFixed(7))]);
  }

  // Close the polygon
  if (points.length > 0) {
    points.push(points[0]);
  }

  return points;
}

/**
 * Returns color palette tokens for composite position quality labels.
 */
export function getQualityBadgeStyles(qualityLabel?: string | null): {
  bg: string;
  text: string;
  border: string;
  glow: string;
  fillColor: string;
  strokeColor: string;
} {
  const norm = (qualityLabel || "UNKNOWN").toUpperCase();

  switch (norm) {
    case "EXCELLENT":
      return {
        bg: "rgba(16, 185, 129, 0.15)",
        text: "#10b981",
        border: "rgba(16, 185, 129, 0.4)",
        glow: "0 0 10px rgba(16, 185, 129, 0.3)",
        fillColor: "#10b981",
        strokeColor: "#059669",
      };
    case "GOOD":
      return {
        bg: "rgba(6, 182, 212, 0.15)",
        text: "#06b6d4",
        border: "rgba(6, 182, 212, 0.4)",
        glow: "0 0 10px rgba(6, 182, 212, 0.3)",
        fillColor: "#06b6d4",
        strokeColor: "#0891b2",
      };
    case "FAIR":
      return {
        bg: "rgba(245, 158, 11, 0.15)",
        text: "#f59e0b",
        border: "rgba(245, 158, 11, 0.4)",
        glow: "0 0 10px rgba(245, 158, 11, 0.3)",
        fillColor: "#f59e0b",
        strokeColor: "#d97706",
      };
    case "POOR":
      return {
        bg: "rgba(239, 68, 68, 0.15)",
        text: "#ef4444",
        border: "rgba(239, 68, 68, 0.4)",
        glow: "0 0 10px rgba(239, 68, 68, 0.3)",
        fillColor: "#ef4444",
        strokeColor: "#dc2626",
      };
    case "INVALID":
    default:
      return {
        bg: "rgba(107, 114, 128, 0.15)",
        text: "#9ca3af",
        border: "rgba(107, 114, 128, 0.4)",
        glow: "none",
        fillColor: "#6b7280",
        strokeColor: "#4b5563",
      };
  }
}

/**
 * Format True North azimuth into human readable string with cardinal orientation.
 */
export function formatOrientationAzimuth(orientationDeg?: number | null): string {
  if (orientationDeg === undefined || orientationDeg === null || isNaN(orientationDeg)) {
    return "N/A";
  }

  const deg = (orientationDeg % 180 + 180) % 180;
  let cardinal = "N-S";
  if (deg >= 22.5 && deg < 67.5) {
    cardinal = "NE-SW";
  } else if (deg >= 67.5 && deg < 112.5) {
    cardinal = "E-W";
  } else if (deg >= 112.5 && deg < 157.5) {
    cardinal = "NW-SE";
  }

  return `${deg.toFixed(1)}° (${cardinal})`;
}

import L from "leaflet";

import type { AssetRecord } from "../api/assets";
import type { AssetTypeSettings } from "./mapViewConfig";
import {
  ASSET_TYPE_SETTINGS,
  DEFAULT_ASSET_TYPE_SETTINGS,
  TRIANGULATION_RAY_COLORS,
  VEHICLE_TYPE_KEYS,
} from "./mapViewConfig";
// import { getMilitaryCameraSvg } from "./MilitaryCameraMarker";
import { getRawIconSvg } from "./assetIconRegistry";

export function getHeatCellColor(density: number): string {
  if (density >= 0.8) return "#ef4444";
  if (density >= 0.6) return "#f97316";
  if (density >= 0.4) return "#f59e0b";
  if (density >= 0.2) return "#84cc16";
  return "#38bdf8";
}

export function hashSourceId(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

export function getTriangulationColor(sourceId: string): string {
  const idx = hashSourceId(sourceId) % TRIANGULATION_RAY_COLORS.length;
  return TRIANGULATION_RAY_COLORS[idx];
}

export function getAssetTypeSettings(assetType?: string | null): AssetTypeSettings {
  if (!assetType) {
    return DEFAULT_ASSET_TYPE_SETTINGS;
  }
  const normalized = assetType.trim().toUpperCase();
  return ASSET_TYPE_SETTINGS[normalized] ?? {
    label: assetType,
    symbol: normalized.slice(0, 2),
    markerColor: DEFAULT_ASSET_TYPE_SETTINGS.markerColor,
    markerSize: DEFAULT_ASSET_TYPE_SETTINGS.markerSize,
  };
}

export function isJammerAssetType(assetType?: string | null): boolean {
  return (assetType ?? "").trim().toUpperCase().includes("JAMMER");
}

/**
 * Asset types shown on the DF Intelligence map: Direction Finder, APU, Jammer, Radar.
 * APU / Jammer matching mirrors MapView's existing apuAssets / jammerAssets filters.
 */
export function isDfIntelligenceAssetType(assetType?: string | null): boolean {
  const t = (assetType ?? "").trim().toUpperCase();
  return (
    t === "DIRECTION_FINDER" ||
    t === "RADAR" ||
    isJammerAssetType(t) ||
    t.includes("APU") ||
    t.includes("POSITIONER")
  );
}

export function getAssetCircleRadiusMeters(asset: AssetRecord): number | null {
  if (typeof asset.circle_range_km === "number" && asset.circle_range_km > 0) {
    return asset.circle_range_km * 1000;
  }
  const radiusMeters = typeof asset.range_m === "number" ? asset.range_m : null;
  if (!Number.isFinite(radiusMeters) || (radiusMeters ?? 0) <= 0) {
    return null;
  }
  return radiusMeters;
}

export function getShapeSvg(shape: AssetTypeSettings["shape"], size: number, color: string): string {
  const stroke = "#ffffff";
  const strokeWidth = 2;
  const mid = size / 2;
  const pad = 2;
  const max = size - pad;

  if (shape === "hex") {
    return `<polygon points="${mid},${pad} ${max - 6},${size * 0.28} ${max - 6},${size * 0.72} ${mid},${max} ${pad + 6},${size * 0.72} ${pad + 6},${size * 0.28}" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
  }

  if (shape === "diamond") {
    return `<polygon points="${mid},${pad} ${max},${mid} ${mid},${max} ${pad},${mid}" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
  }

  if (shape === "square") {
    return `<rect x="${pad}" y="${pad}" width="${size - pad * 2}" height="${size - pad * 2}" rx="7" ry="7" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
  }

  if (shape === "triangle") {
    return `<polygon points="${mid},${pad} ${max},${max - 2} ${pad},${max - 2}" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
  }

  if (shape === "shield") {
    return `<path d="M ${mid} ${pad} L ${max - 3} ${size * 0.24} L ${max - 5} ${size * 0.65} L ${mid} ${max} L ${pad + 5} ${size * 0.65} L ${pad + 3} ${size * 0.24} Z" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
  }

  return `<circle cx="${mid}" cy="${mid}" r="${size * 0.44}" fill="${color}" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
}

export function getZoomScale(zoom: number): number {
  const normalized = 0.75 + (zoom - 10) * 0.07;
  return Math.max(0.7, Math.min(1.35, normalized));
}

// ─── Vehicle SVG icon paths (viewBox 0 0 32 32) ──────────────────────────────

const VEHICLE_SVG_PATHS: Record<string, string> = {
  // Tank / Armored — boxy hull + turret + barrel
  VEHICLE_ARMORED: `
    <rect x="3" y="13" width="26" height="11" rx="2" fill="COLOR" stroke="#fff" stroke-width="1.2"/>
    <rect x="8" y="9"  width="14" height="7"  rx="2" fill="COLOR" opacity="0.9"/>
    <rect x="13" y="6" width="6"  height="5"  rx="1" fill="COLOR"/>
    <rect x="19" y="7" width="8"  height="2"  rx="1" fill="#fff" opacity="0.8"/>
    <rect x="2"  y="20" width="5" height="5"  rx="1" fill="COLOR" opacity="0.7"/>
    <rect x="25" y="20" width="5" height="5"  rx="1" fill="COLOR" opacity="0.7"/>
  `,
  // Jeep / Patrol — rounded body + windshield + wheels
  VEHICLE_PATROL: `
    <rect x="4"  y="15" width="24" height="9"  rx="3" fill="COLOR" stroke="#fff" stroke-width="1.2"/>
    <rect x="8"  y="10" width="16" height="8"  rx="3" fill="COLOR" opacity="0.85"/>
    <rect x="10" y="11" width="12" height="5"  rx="2" fill="#fff" opacity="0.25"/>
    <circle cx="9"  cy="25" r="3.5" fill="#1a1a2e" stroke="#fff" stroke-width="1.2"/>
    <circle cx="23" cy="25" r="3.5" fill="#1a1a2e" stroke="#fff" stroke-width="1.2"/>
  `,
  // Cargo truck — cab + long bed
  VEHICLE_TRUCK: `
    <rect x="2"  y="14" width="16" height="10" rx="2" fill="COLOR" stroke="#fff" stroke-width="1.2"/>
    <rect x="18" y="11" width="12" height="13" rx="2" fill="COLOR" opacity="0.9"/>
    <rect x="19" y="12" width="10" height="6"  rx="1" fill="#fff" opacity="0.2"/>
    <circle cx="7"  cy="25" r="3"   fill="#1a1a2e" stroke="#fff" stroke-width="1.2"/>
    <circle cx="14" cy="25" r="3"   fill="#1a1a2e" stroke="#fff" stroke-width="1.2"/>
    <circle cx="25" cy="25" r="3"   fill="#1a1a2e" stroke="#fff" stroke-width="1.2"/>
  `,
  // Ambulance — van body + red cross
  VEHICLE_MEDICAL: `
    <rect x="3"  y="12" width="26" height="12" rx="3" fill="COLOR" stroke="#fff" stroke-width="1.2"/>
    <rect x="6"  y="9"  width="14" height="7"  rx="2" fill="COLOR" opacity="0.85"/>
    <rect x="13" y="14" width="6"  height="2"  rx="1" fill="#fff"/>
    <rect x="15" y="12" width="2"  height="6"  rx="1" fill="#fff"/>
    <circle cx="9"  cy="25" r="3"   fill="#1a1a2e" stroke="#fff" stroke-width="1.2"/>
    <circle cx="23" cy="25" r="3"   fill="#1a1a2e" stroke="#fff" stroke-width="1.2"/>
  `,
  // Convoy — two linked vehicles
  VEHICLE_CONVOY: `
    <rect x="2"  y="15" width="12" height="8"  rx="2" fill="COLOR" stroke="#fff" stroke-width="1"/>
    <rect x="18" y="13" width="12" height="10" rx="2" fill="COLOR" stroke="#fff" stroke-width="1"/>
    <rect x="4"  y="12" width="8"  height="5"  rx="1" fill="COLOR" opacity="0.8"/>
    <rect x="20" y="10" width="8"  height="5"  rx="1" fill="COLOR" opacity="0.8"/>
    <line x1="14" y1="19" x2="18" y2="19" stroke="#fff" stroke-width="1.5" stroke-dasharray="2 1"/>
    <circle cx="6"  cy="24" r="2.5" fill="#1a1a2e" stroke="#fff" stroke-width="1"/>
    <circle cx="12" cy="24" r="2.5" fill="#1a1a2e" stroke="#fff" stroke-width="1"/>
    <circle cx="21" cy="24" r="2.5" fill="#1a1a2e" stroke="#fff" stroke-width="1"/>
    <circle cx="27" cy="24" r="2.5" fill="#1a1a2e" stroke="#fff" stroke-width="1"/>
  `,
};

// function buildVehicleIcon(
//   typeKey: string,
//   color: string,
//   size: number,
//   opacity: number,
//   heading?: number,
// ): L.DivIcon {
//   const pathTemplate = VEHICLE_SVG_PATHS[typeKey] ?? VEHICLE_SVG_PATHS["VEHICLE_PATROL"];
//   const paths = pathTemplate.replace(/COLOR/g, color);
function buildVehicleIcon(
  typeKey: string,
  color: string,
  size: number,
  opacity: number,
  heading?: number,
): L.DivIcon {
  const rawShape = getRawIconSvg(typeKey) ?? getRawIconSvg("VEHICLE_PATROL") ?? "";
  const innerMatch = rawShape.match(/<svg[^>]*>([\s\S]*)<\/svg>/);
  const paths = (innerMatch ? innerMatch[1] : rawShape).replace(/\{\{COLOR\}\}/g, color);

  // Outer glow ring
  const ring = `<circle cx="16" cy="16" r="15" fill="none" stroke="${color}" stroke-width="1.5" opacity="0.5"/>`;

  // Direction indicator arrow (points up, rotated by heading)
  const headingDeg = typeof heading === "number" && isFinite(heading) ? heading : 0;
  const arrow = headingDeg > 0
    ? `<polygon points="16,1 13,6 16,4 19,6" fill="${color}" opacity="0.9" transform="rotate(${headingDeg}, 16, 16)"/>`
    : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32" opacity="${opacity}">
    <circle cx="16" cy="16" r="15" fill="#0A1628" opacity="0.92"/>
    ${ring}
    ${paths}
    ${arrow}
  </svg>`;

  return L.divIcon({
    html: svg,
    className: "leaflet-vehicle-icon",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2)],
  });
}

export function buildAssetIcon(settings: AssetTypeSettings, status: string, zoom: number, assetType?: string | null, heading?: number, iconKey?: string | null): L.Icon | L.DivIcon {
  const normalizedStatus = String(status).toUpperCase();
  const isJamming = normalizedStatus === "JAMMING";
  const isActive = normalizedStatus === "ACTIVE" || normalizedStatus === "JAMMING";
  const opacity = isActive ? 1 : 0.45;
  const size = Math.max(20, Math.round(settings.markerSize * getZoomScale(zoom)));

  // ── Camera markers get custom military CCTV/PTZ icons ─────────────────────
  const chosenIcon = (iconKey ?? "").trim().toUpperCase();
  // Cameras with no icon chosen (e.g. ONVIF-discovered) still get the camera icon.
  const assetTypeKey = (assetType ?? "").trim().toUpperCase();
  const fallbackIcon = assetTypeKey.includes("CAMERA") ? "CAMERA" : "";
  const normalizedType = chosenIcon && getRawIconSvg(chosenIcon) ? chosenIcon : fallbackIcon;

  if (normalizedType === "CAMERA") {
    const scale = 0.75 + (zoom - 10) * 0.07;
    const zoomScale = Math.max(0.7, Math.min(1.35, scale));
    const width = Math.round(52 * zoomScale);
    const height = Math.round(56 * zoomScale);
    // const svg = getMilitaryCameraSvg(status, zoom);
    const normalizedStatus = String(status).toUpperCase();
    const isOfflineCam = normalizedStatus === "OFFLINE" || normalizedStatus === "INACTIVE" || normalizedStatus === "UNKNOWN";
    const isErrorCam = normalizedStatus === "ERROR" || normalizedStatus === "FAILED";
    const camOpacity = isOfflineCam ? 0.45 : 1;
    const camGlowColor = isErrorCam ? "#ef4444" : isOfflineCam ? "#64748b" : "#00f5d4";
    const rawCameraSvg = getRawIconSvg("CAMERA") ?? "";
    const svg = rawCameraSvg
      .replace(/\{\{GLOW_COLOR\}\}/g, camGlowColor)
      .replace(/\{\{OPACITY\}\}/g, String(camOpacity));

    return L.divIcon({
      html: svg,
      className: "leaflet-camera-icon",
      iconSize: [width, height],
      iconAnchor: [width / 2, Math.round(height * 0.844)],
      popupAnchor: [0, -height],
    });
  }

  // ── Vehicle types get dedicated silhouette icons ──────────────────────────
  if (VEHICLE_TYPE_KEYS.has(normalizedType) && VEHICLE_SVG_PATHS[normalizedType]) {
    return buildVehicleIcon(normalizedType, settings.markerColor, size, opacity, heading);
  }
  // ─────────────────────────────────────────────────────────────────────────
  // const markerColor = isJamming ? "#dc2626" : settings.markerColor;
  // const jammingRing = isJamming
  //   ? `<circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.47}" fill="none" stroke="#f59e0b" stroke-width="${Math.max(2, Math.round(size * 0.08))}" opacity="0.95" />`
  //   : "";
  // const svg = `
  //   <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" opacity="${opacity}">
  //     ${jammingRing}
  //     ${getShapeSvg(settings.shape, size, markerColor)}
  //     <text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" fill="#ffffff" font-family="Inter, sans-serif" font-size="${Math.max(10, Math.floor(size / 3.1))}" font-weight="700">${settings.symbol}</text>
  //   </svg>
  // `.trim();
  const markerColor = isJamming ? "#dc2626" : settings.markerColor;
  const jammingRing = isJamming
    ? `<circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.47}" fill="none" stroke="#f59e0b" stroke-width="${Math.max(2, Math.round(size * 0.08))}" opacity="0.95" />`
    : "";

  const rawRegistryIcon = getRawIconSvg(normalizedType);
  let shapeMarkup: string;
  if (rawRegistryIcon) {
    const innerMatch = rawRegistryIcon.match(/<svg[^>]*viewBox="0 0 32 32"[^>]*>([\s\S]*)<\/svg>/);
    const innerContent = (innerMatch ? innerMatch[1] : rawRegistryIcon).replace(/\{\{COLOR\}\}/g, markerColor);
    shapeMarkup = `<g transform="translate(${size/2 - size*0.44}, ${size/2 - size*0.44}) scale(${(size*0.88)/32})">${innerContent}</g>`;
  } else {
    shapeMarkup = getShapeSvg(settings.shape, size, markerColor);
  }

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" opacity="${opacity}">
      ${jammingRing}
      ${shapeMarkup}
    </svg>
  `.trim();

  const iconUrl = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;

  return L.icon({
    iconUrl,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2)],
  });
}

export function toQuadKey(x: number, y: number, z: number): string {
  let quadKey = "";
  for (let i = z; i > 0; i -= 1) {
    let digit = 0;
    const mask = 1 << (i - 1);
    if ((x & mask) !== 0) {
      digit += 1;
    }
    if ((y & mask) !== 0) {
      digit += 2;
    }
    quadKey += digit.toString();
  }
  return quadKey;
}

export function getBearingDegrees(from: L.LatLng, to: L.LatLng): number {
  const fromLat = (from.lat * Math.PI) / 180;
  const toLat = (to.lat * Math.PI) / 180;
  const deltaLon = ((to.lng - from.lng) * Math.PI) / 180;

  const y = Math.sin(deltaLon) * Math.cos(toLat);
  const x = Math.cos(fromLat) * Math.sin(toLat) - Math.sin(fromLat) * Math.cos(toLat) * Math.cos(deltaLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function destinationPointFromBearing(
  center: [number, number],
  bearingDegrees: number,
  distanceMeters: number,
): [number, number] {
  const earthRadiusMeters = 6371000;
  const bearingRadians = (bearingDegrees * Math.PI) / 180;
  const angularDistance = distanceMeters / earthRadiusMeters;
  const lat1 = (center[0] * Math.PI) / 180;
  const lon1 = (center[1] * Math.PI) / 180;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance) +
    Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearingRadians),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearingRadians) * Math.sin(angularDistance) * Math.cos(lat1),
      Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2),
    );

  return [(lat2 * 180) / Math.PI, (((lon2 * 180) / Math.PI + 540) % 360) - 180];
}

export function extractTcpBearing(parsedFields?: Record<string, string>): {
  bearingDeg: number;
  sourceKey: string;
  sourceValue: string;
} | null {
  if (!parsedFields) {
    return null;
  }

  const keyPattern = /(bearing|aoa|doa|azimuth|direction|angle|value)/i;

  for (const [key, value] of Object.entries(parsedFields)) {
    if (!keyPattern.test(key)) {
      continue;
    }

    const match = value.match(/-?\d+(?:\.\d+)?/);
    if (!match) {
      continue;
    }

    const parsed = Number(match[0]);
    if (!Number.isFinite(parsed)) {
      continue;
    }

    const normalized = ((parsed % 360) + 360) % 360;
    return {
      bearingDeg: normalized,
      sourceKey: key,
      sourceValue: value,
    };
  }

  return null;
}

export function buildPointDetails(latLngs: L.LatLng[], closedShape: boolean, includeDistance: boolean = false): string {
  let cumulativeMeters = 0;

  return latLngs
    .map((point, index) => {
      const previousPoint = index > 0 ? latLngs[index - 1] : null;
      if (previousPoint) {
        cumulativeMeters += previousPoint.distanceTo(point);
      }

      const nextPoint =
        index < latLngs.length - 1 ? latLngs[index + 1] : closedShape && latLngs.length > 2 ? latLngs[0] : null;
      const angleText = nextPoint ? `${getBearingDegrees(point, nextPoint).toFixed(1)} deg` : "-";
      const segmentMeters = previousPoint ? previousPoint.distanceTo(point) : 0;
      const distanceText = includeDistance
        ? ` | Dist(prev): ${(segmentMeters / 1000).toFixed(3)} km | Cum: ${(cumulativeMeters / 1000).toFixed(3)} km`
        : "";
      return `P${index + 1}: ${point.lat.toFixed(6)}, ${point.lng.toFixed(6)} | Angle: ${angleText}${distanceText}`;
    })
    .join("<br/>");
}
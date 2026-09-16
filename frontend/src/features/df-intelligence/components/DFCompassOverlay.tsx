import React, { Fragment, useMemo } from "react";
import { Circle, Polyline, Marker, useMap } from "react-leaflet";
import L from "leaflet";
import { destinationPointFromBearing } from "../../../components/mapViewUtils";

export const COMPASS_DEGREE_HEADINGS = [0, 45, 90, 135, 180, 225, 270, 315];

export const COMPASS_CARDINAL_HEADINGS = [
  { heading: 0, label: "N" },
  { heading: 90, label: "E" },
  { heading: 180, label: "S" },
  { heading: 270, label: "W" },
];

export interface DFCompassStationProps {
  id: string;
  name?: string;
  latitude: number;
  longitude: number;
  bearing_deg?: number | null;
  raw_bearing_deg?: number | null;
  radius_m?: number;
  color?: string;
  is_selected?: boolean;
  onSelect?: (id: string) => void;
}

export interface DFCompassOverlayProps {
  stations: DFCompassStationProps[];
  defaultRadiusM?: number;
  selectedStationId?: string | null;
  onSelectStation?: (id: string) => void;
}

/**
 * Computes the complete 0°–360° tactical compass geometry around a DF sensor center.
 * Matches Tactical Map geometry and styling 1:1.
 */
export function computeDFCompassGeometry(
  center: [number, number],
  radiusM: number,
  mapZoom: number = 13
) {
  const latRad = (center[0] * Math.PI) / 180;
  const metersPerPixel = (156543.033928 * Math.cos(latRad)) / Math.pow(2, mapZoom || 13);
  const radiusInPixels = radiusM / metersPerPixel;

  let visibilityMode: "HIGH" | "MEDIUM" | "LOW" = "HIGH";
  if (radiusInPixels < 35) {
    visibilityMode = "LOW";
  } else if (radiusInPixels < 75) {
    visibilityMode = "MEDIUM";
  }

  if (visibilityMode === "LOW") {
    return {
      visibilityMode,
      degreeLabels: [],
      cardinalLabels: [],
      majorTicks: [] as [[number, number], [number, number]][],
      mediumTicks: [] as [[number, number], [number, number]][],
      minorTicks: [] as [[number, number], [number, number]][],
      northPointerPos: [0, 0] as [number, number],
    };
  }

  const activeDegreeHeadings =
    visibilityMode === "MEDIUM"
      ? COMPASS_DEGREE_HEADINGS.filter((h) => h % 90 === 0)
      : COMPASS_DEGREE_HEADINGS;

  // Degree labels: 270° uses 0.66R; 0°/90°/180° use 0.71R; intermediate degrees use 0.81R
  const degreeLabels = activeDegreeHeadings.map((heading) => {
    let offsetMultiplier = 0.81;
    if (heading === 270) {
      offsetMultiplier = 0.66;
    } else if (heading % 90 === 0) {
      offsetMultiplier = 0.71;
    }
    return {
      heading,
      label: `${heading}°`,
      pos: destinationPointFromBearing(center, heading, radiusM * offsetMultiplier),
    };
  });

  // Cardinal labels: N(0), E(90), S(180), W(270) at 0.88R
  const cardinalLabels = COMPASS_CARDINAL_HEADINGS.map(({ heading, label }) => ({
    heading,
    label,
    pos: destinationPointFromBearing(center, heading, radiusM * 0.88),
  }));

  // Tactical North Pointer above 0° (at 1.05R)
  const northPointerPos = destinationPointFromBearing(center, 0, radiusM * 1.05);

  // Tactical Compass Perimeter Ticks (Major: 45°, Medium: 15°, Minor: 5°)
  const majorTicks: [[number, number], [number, number]][] = [];
  const mediumTicks: [[number, number], [number, number]][] = [];
  const minorTicks: [[number, number], [number, number]][] = [];

  for (let deg = 0; deg < 360; deg += 5) {
    if (deg % 45 === 0) {
      const pStart = destinationPointFromBearing(center, deg, radiusM * 0.94);
      const pEnd = destinationPointFromBearing(center, deg, radiusM * 1.0);
      majorTicks.push([pStart, pEnd]);
    } else if (deg % 15 === 0) {
      const pStart = destinationPointFromBearing(center, deg, radiusM * 0.96);
      const pEnd = destinationPointFromBearing(center, deg, radiusM * 1.0);
      mediumTicks.push([pStart, pEnd]);
    } else if (visibilityMode === "HIGH") {
      const pStart = destinationPointFromBearing(center, deg, radiusM * 0.975);
      const pEnd = destinationPointFromBearing(center, deg, radiusM * 1.0);
      minorTicks.push([pStart, pEnd]);
    }
  }

  return {
    visibilityMode,
    degreeLabels,
    cardinalLabels,
    majorTicks,
    mediumTicks,
    minorTicks,
    northPointerPos,
  };
}

/**
 * 0°–360° DF Compass Component.
 * Shared component providing identical radial compass visualization across Tactical Map and DF Intelligence.
 */
export const DFCompassOverlay: React.FC<DFCompassOverlayProps> = ({
  stations,
  defaultRadiusM = 6000,
  selectedStationId,
  onSelectStation,
}) => {
  const map = useMap();
  const mapZoom = map.getZoom();

  return (
    <Fragment>
      {stations.map((st) => {
        if (!st.latitude || !st.longitude || isNaN(st.latitude) || isNaN(st.longitude)) {
          return null;
        }

        const center: [number, number] = [st.latitude, st.longitude];
        const radiusM = st.radius_m || defaultRadiusM;
        const geom = computeDFCompassGeometry(center, radiusM, mapZoom);
        const isSelected = selectedStationId === st.id || st.is_selected;

        // Normalize DOA 0-360°
        const rawDoa = st.bearing_deg;
        const doa =
          typeof rawDoa === "number" && !isNaN(rawDoa)
            ? ((rawDoa % 360) + 360) % 360
            : null;

        // 1. North Reference Line (0° True North)
        const northEnd = destinationPointFromBearing(center, 0, radiusM);
        const northLabelPos = destinationPointFromBearing(center, 0, radiusM * 0.76);

        // 2. DOA Angle Arc (clockwise from North to calibrated DOA)
        const arcPositions: [number, number][] = [];
        const arcRadiusM = radiusM * 0.35;
        if (doa !== null) {
          const steps = Math.max(15, Math.ceil(doa / 3));
          for (let i = 0; i <= steps; i++) {
            const angle = (i / steps) * doa;
            arcPositions.push(destinationPointFromBearing(center, angle, arcRadiusM));
          }
        }

        // 3. DOA Degree Label (near midpoint of angle arc)
        const midAngleDeg = doa !== null ? doa / 2 : 0;
        const labelRadiusM = arcRadiusM * 1.18;
        const doaLabelPos =
          doa !== null
            ? destinationPointFromBearing(center, midAngleDeg, labelRadiusM)
            : null;
        const doaLabelText =
          doa !== null
            ? Number.isInteger(doa)
              ? `${doa}°`
              : `${Number(doa.toFixed(1))}°`
            : "";

        // 4. Internal tactical DOA arrow (from 0.04R to 0.94R)
        const doaArrowStart =
          doa !== null ? destinationPointFromBearing(center, doa, radiusM * 0.04) : null;
        const doaArrowEnd =
          doa !== null ? destinationPointFromBearing(center, doa, radiusM * 0.94) : null;

        const mainColor = st.color || "#00e5ff";
        const ringFillColor = isSelected ? "rgba(0, 229, 255, 0.12)" : "rgba(11, 26, 46, 0.28)";

        return (
          <Fragment key={`df-compass-${st.id}`}>
            {/* ── BASE COMPASS PERIMETER CIRCLE ── */}
            <Circle
              center={center}
              radius={radiusM}
              pathOptions={{
                color: isSelected ? "#00e5ff" : mainColor,
                weight: isSelected ? 3.0 : 2.0,
                fillColor: ringFillColor,
                fillOpacity: isSelected ? 0.28 : 0.12,
                dashArray: isSelected ? undefined : "6 4",
              }}
              eventHandlers={{
                click: () => onSelectStation?.(st.id),
              }}
            />

            {/* ── CONCENTRIC INNER REFERENCE RINGS (Phase 4) ── */}
            {/* 50% Inner Reference Ring */}
            <Circle
              center={center}
              radius={radiusM * 0.5}
              pathOptions={{
                color: isSelected ? "#00e5ff" : mainColor,
                weight: 1.2,
                dashArray: "4 6",
                fillOpacity: 0,
                opacity: isSelected ? 0.6 : 0.35,
              }}
              interactive={false}
            />
            {/* 25% Inner Reference Ring */}
            <Circle
              center={center}
              radius={radiusM * 0.25}
              pathOptions={{
                color: isSelected ? "#00e5ff" : mainColor,
                weight: 1.0,
                dashArray: "3 7",
                fillOpacity: 0,
                opacity: isSelected ? 0.45 : 0.2,
              }}
              interactive={false}
            />
            {/* Selected Outer Halo Ring */}
            {isSelected && (
              <Circle
                center={center}
                radius={radiusM * 1.03}
                pathOptions={{
                  color: "#00e5ff",
                  weight: 2.2,
                  dashArray: "8 4",
                  fillOpacity: 0,
                  opacity: 0.85,
                }}
                interactive={false}
              />
            )}

            {/* ── NORTH REFERENCE LINE (0° True North) ── */}
            <Polyline
              positions={[center, northEnd]}
              pathOptions={{
                color: "#18181b",
                weight: 2,
                dashArray: "3 5",
                opacity: 0.85,
                interactive: false,
              }}
            />

            {geom.visibilityMode !== "LOW" && (
              <Marker
                position={northLabelPos}
                icon={L.divIcon({
                  className: "",
                  html: `<div style="color: #f8fafc; font-weight: 700; font-size: 11px; font-family: monospace; white-space: nowrap; text-align: center;">0°</div>`,
                  iconSize: [26, 18],
                  iconAnchor: [13, 9],
                })}
                interactive={false}
              />
            )}

            {/* ── RED DOA ARC ── */}
            {doa !== null && arcPositions.length > 1 && (
              <Polyline
                positions={arcPositions}
                pathOptions={{
                  color: "#ef4444",
                  weight: 3.5,
                  opacity: 0.95,
                  lineCap: "round",
                  lineJoin: "round",
                  interactive: false,
                }}
              />
            )}

            {/* ── DOA DEGREE LABEL ── */}
            {doa !== null && doaLabelPos && (
              <Marker
                position={doaLabelPos}
                icon={L.divIcon({
                  className: "",
                  html: `<div style="color: #ef4444; font-weight: 800; font-size: 11px; background: rgba(255, 255, 255, 0.96); padding: 1px 6px; border-radius: 4px; border: 1.5px solid #f87171; box-shadow: 0 1px 4px rgba(0,0,0,0.3); white-space: nowrap; text-align: center; font-family: monospace;">${st.name || st.id}: ${doaLabelText}</div>`,
                  iconSize: [64, 20],
                  iconAnchor: [32, 10],
                })}
                interactive={false}
              />
            )}

            {/* ── COMPASS PERIMETER TICKS ── */}
            {geom.majorTicks.length > 0 && (
              <Polyline
                positions={geom.majorTicks}
                pathOptions={{
                  color: "#f8fafc",
                  weight: 2.5,
                  opacity: 0.9,
                  interactive: false,
                }}
              />
            )}
            {geom.mediumTicks.length > 0 && (
              <Polyline
                positions={geom.mediumTicks}
                pathOptions={{
                  color: "#cbd5e1",
                  weight: 1.5,
                  opacity: 0.7,
                  interactive: false,
                }}
              />
            )}
            {geom.minorTicks.length > 0 && (
              <Polyline
                positions={geom.minorTicks}
                pathOptions={{
                  color: "#94a3b8",
                  weight: 1,
                  opacity: 0.45,
                  interactive: false,
                }}
              />
            )}

            {/* ── TACTICAL NORTH POINTER ABOVE 0° ── */}
            {geom.northPointerPos && geom.northPointerPos[0] !== 0 && (
              <Marker
                position={geom.northPointerPos}
                icon={L.divIcon({
                  className: "",
                  html: `<div style="display: flex; align-items: center; justify-content: center; width: 16px; height: 22px;"><svg viewBox="0 0 16 22" width="14" height="20" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M7 0L14 11L7 22L0 11L7 0Z" fill="#18181b" stroke="#cbd5e1" stroke-width="1.5"/><path d="M7 4L10 11L7 18L4 11L7 4Z" fill="#f8fafc" opacity="0.6"/></svg></div>`,
                  iconSize: [16, 22],
                  iconAnchor: [8, 11],
                })}
                interactive={false}
              />
            )}

            {/* ── INTERNAL TACTICAL DOA ARROW OVERLAY ── */}
            {doa !== null && doaArrowStart && doaArrowEnd && geom.visibilityMode !== "LOW" && (
              <Polyline
                positions={[doaArrowStart, doaArrowEnd]}
                pathOptions={{
                  color: isSelected ? "#00e5ff" : mainColor,
                  weight: isSelected ? 4.5 : 3.5,
                  opacity: 0.95,
                  interactive: false,
                }}
              />
            )}
            {doa !== null && doaArrowEnd && geom.visibilityMode !== "LOW" && (
              <Marker
                position={doaArrowEnd}
                icon={L.divIcon({
                  className: "",
                  html: `<div style="display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; transform: rotate(${doa}deg); transform-origin: center center;"><svg viewBox="0 0 22 22" width="20" height="20" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M11 2L18 19L11 15L4 19L11 2Z" fill="${isSelected ? "#00e5ff" : mainColor}" stroke="#18181b" stroke-width="1.5" stroke-linejoin="round"/></svg></div>`,
                  iconSize: [22, 22],
                  iconAnchor: [11, 11],
                })}
                interactive={false}
              />
            )}

            {/* ── VISUAL COMPASS DEGREE LABELS ── */}
            {geom.degreeLabels.map((item) => (
              <Marker
                key={`compass-deg-${st.id}-${item.heading}`}
                position={item.pos}
                icon={L.divIcon({
                  className: "",
                  html: `<div style="color: #f8fafc; font-weight: 700; font-size: 11px; font-family: monospace; white-space: nowrap; text-align: center;">${item.label}</div>`,
                  iconSize: [30, 18],
                  iconAnchor: [15, 9],
                })}
                interactive={false}
              />
            ))}

            {/* ── VISUAL COMPASS CARDINAL LABELS (N, E, S, W) ── */}
            {geom.cardinalLabels.map((item) => (
              <Marker
                key={`compass-cardinal-${st.id}-${item.heading}`}
                position={item.pos}
                icon={L.divIcon({
                  className: "",
                  html: `<div style="color: #FF3B30; font-weight: 900; font-size: 18px; white-space: nowrap; text-align: center; font-family: monospace, sans-serif; letter-spacing: 1px;">${item.label}</div>`,
                  iconSize: [26, 26],
                  iconAnchor: [13, 13],
                })}
                interactive={false}
              />
            ))}
          </Fragment>
        );
      })}
    </Fragment>
  );
};

export default DFCompassOverlay;

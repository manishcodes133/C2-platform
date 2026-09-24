import React, { useState } from "react";
import { Polyline, Tooltip, LayerGroup } from "react-leaflet";
import type { MapConfigSummary } from "../../api";
import { TopologyDebugOptions } from "./TopologyDebugControl";

interface Props {
  config: MapConfigSummary;
  debugOptions: TopologyDebugOptions;
  highlightedPathId?: string | null;
}

// Add a quick style injection for the glow effect on SVG paths
if (typeof document !== "undefined") {
  const style = document.createElement("style");
  style.innerHTML = `
    .pids-zone-path-highlighted {
      filter: drop-shadow(0 0 8px currentColor);
      stroke-linecap: round;
      stroke-linejoin: round;
      transition: stroke-width 0.2s, opacity 0.2s, filter 0.2s;
    }
    .pids-zone-path {
      transition: stroke-width 0.2s, opacity 0.2s;
    }
  `;
  document.head.appendChild(style);
}

export const ZONE_COLORS = [
  "#1e88e5", // Zone 1: blue
  "#43a047", // Zone 2: green
  "#fb8c00", // Zone 3: orange
  "#8e24aa", // Zone 4: purple
  "#fdd835", // Zone 5: yellow
  "#00acc1", // Zone 6: cyan
  "#d81b60", // Zone 7: pink
  "#3949ab", // Zone 8: indigo
  "#00897b", // Zone 9: teal
  "#c0ca33", // Zone 10: lime
];

export function getZoneColor(zoneNumber: number): string {
  const index = Math.max(0, zoneNumber - 1) % ZONE_COLORS.length;
  return ZONE_COLORS[index];
}

export default function ZoneRenderer({ config, debugOptions, highlightedPathId }: Props) {
  const { zones } = config;
  
  const [hoveredPathId, setHoveredPathId] = useState<string | null>(null);

  return (
    <>
      {zones.map((zone) => {
        const baseColor = getZoneColor(zone.zone_number);
        
        // Debug logging for zone processing
        console.log(`\n[ZONE RENDER]`);
        console.log(`Zone ${zone.zone_number}`);
        console.log(`Paths: ${zone.paths.length}`);
        console.log(`Colour: ${baseColor}`);

        const sortedPaths = [...zone.paths].sort((a, b) => a.sequence_no - b.sequence_no);
        
        const pathElements = sortedPaths.map((path) => {
          if (!path.is_enabled) return null;
          
          const positions: [number, number][] = [
            [path.start_point.latitude, path.start_point.longitude],
            [path.end_point.latitude, path.end_point.longitude]
          ];
          
          // Determine rendering state based on highlight/hover
          const isHovered = hoveredPathId === path.id;
          let weight = 4;
          let opacity = 0.85;
          let className = "pids-zone-path";

          if (highlightedPathId) {
            // Alarm mapping mode
            if (highlightedPathId === path.id) {
              weight = 8;
              opacity = 1;
              className = "pids-zone-path-highlighted";
            } else {
              opacity = 0.3; // fade all other paths
            }
          } else {
            // Normal interaction mode
            if (isHovered) {
              weight = 6;
              opacity = 1;
              // We do not change base color anymore as per user requirement "Do not change zone colors"
            }
          }

          return (
            <Polyline
              key={path.id}
              positions={positions}
              color={baseColor}
              weight={weight}
              opacity={opacity}
              pathOptions={{
                color: baseColor,
                weight,
                opacity,
                className,
              }}
              eventHandlers={{
                mouseover: () => setHoveredPathId(path.id),
                mouseout: () => setHoveredPathId(null),
              }}
            >
              <Tooltip sticky>
                <div style={{ fontSize: 11, minWidth: 160 }}>
                  <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 4, color: baseColor }}>
                    Zone {zone.zone_number} — {path.path_name}
                  </div>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <tbody>
                      <tr>
                        <td style={{ opacity: 0.7 }}>Direction</td>
                        <td style={{ textAlign: "right", fontWeight: "bold" }}>
                          {path.start_point.point_number} &rarr; {path.end_point.point_number}
                        </td>
                      </tr>
                      <tr>
                        <td style={{ opacity: 0.7 }}>Length</td>
                        <td style={{ textAlign: "right" }}>
                          {path.path_length_m != null ? `${path.path_length_m.toFixed(1)}m` : "—"}
                        </td>
                      </tr>
                      <tr>
                        <td style={{ opacity: 0.7 }}>Sequence</td>
                        <td style={{ textAlign: "right" }}>{path.sequence_no}</td>
                      </tr>
                      <>
                        <tr>
                          <td colSpan={2} style={{ opacity: 0.5, paddingTop: 4, fontSize: 9 }}>
                            Start: {path.start_point.latitude.toFixed(5)}, {path.start_point.longitude.toFixed(5)}
                          </td>
                        </tr>
                        <tr>
                          <td colSpan={2} style={{ opacity: 0.5, fontSize: 9 }}>
                            End: {path.end_point.latitude.toFixed(5)}, {path.end_point.longitude.toFixed(5)}
                          </td>
                        </tr>
                      </>
                    </tbody>
                  </table>
                </div>
              </Tooltip>
            </Polyline>
          );
        });

        return (
          <LayerGroup key={zone.id}>
            {pathElements}
          </LayerGroup>
        );
      })}
    </>
  );
}

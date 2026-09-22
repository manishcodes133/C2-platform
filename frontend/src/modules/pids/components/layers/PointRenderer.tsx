import React, { useMemo } from "react";
import { Marker, Popup } from "react-leaflet";
import L from "leaflet";
import type { MapConfigSummary, PIDSMapZoneRead } from "../../api";
import { TopologyDebugOptions } from "./TopologyDebugControl";

interface Props {
  config: MapConfigSummary;
  debugOptions: TopologyDebugOptions;
  onPointSelect: (point: MergedPointData) => void;
}

export interface MergedPointData {
  id: string; // The first point's ID for keys
  latitude: number;
  longitude: number;
  altitude: number;
  pointNumbers: Set<number>;
  zones: Set<number>;
  pathNames: Set<string>;
  connectedPathCount: number;
}

function createPointIcon(lowestPointNumber: number, showNumber: boolean) {
  const html = showNumber
    ? `<div style="
        width: 20px; height: 20px; border-radius: 50%;
        background: #000; border: 2px solid #fff;
        color: #fff; font-size: 10px; font-weight: bold;
        display: flex; align-items: center; justify-content: center;
        box-shadow: 0 0 4px rgba(0,0,0,0.5);
      ">${lowestPointNumber}</div>`
    : `<div style="
        width: 10px; height: 10px; border-radius: 50%;
        background: #000; border: 2px solid #fff;
        box-shadow: 0 0 4px rgba(0,0,0,0.5);
      "></div>`;

  return L.divIcon({
    html,
    className: "pids-topology-point",
    iconSize: showNumber ? [20, 20] : [10, 10],
    iconAnchor: showNumber ? [10, 10] : [5, 5],
  });
}

export default function PointRenderer({
  config,
  debugOptions,
  onPointSelect,
}: Props) {
  const pointsMap = useMemo(() => {
    const map = new Map<string, MergedPointData>();

    config.zones.forEach((zone: PIDSMapZoneRead) => {
      zone.paths.forEach((path) => {
        if (!path.is_enabled) return;

        [path.start_point, path.end_point].forEach((pt) => {
          // Use coordinate hashing to detect coincident points
          const coordKey = `${pt.latitude.toFixed(6)},${pt.longitude.toFixed(6)}`;

          if (!map.has(coordKey)) {
            map.set(coordKey, {
              id: pt.id,
              latitude: pt.latitude,
              longitude: pt.longitude,
              altitude: pt.altitude,
              pointNumbers: new Set(),
              zones: new Set(),
              pathNames: new Set(),
              connectedPathCount: 0,
            });
          }

          const data = map.get(coordKey)!;
          data.pointNumbers.add(pt.point_number);
          data.zones.add(zone.zone_number);
          data.pathNames.add(path.path_name);
          data.connectedPathCount += 1;
        });
      });
    });

    // Logging merged points for debugging
    map.forEach((data, key) => {
      if (data.pointNumbers.size > 1) {
        console.log(`\n[POINT RENDER] Shared Point Detected`);
        const sorted = Array.from(data.pointNumbers).sort((a, b) => a - b);
        sorted.forEach(num => console.log(`Point ${num}`));
        console.log(`Merged Marker at ${key}`);
      }
    });

    return map;
  }, [config]);

  return (
    <>
      {Array.from(pointsMap.values()).map((data) => {
        const sortedPoints = Array.from(data.pointNumbers).sort((a, b) => a - b);
        const lowestPointNumber = sortedPoints[0];

        return (
          <Marker
            key={`${data.id}-${debugOptions.showPoints ? 'num' : 'dot'}`}
            position={[data.latitude, data.longitude]}
            icon={createPointIcon(lowestPointNumber, debugOptions.showPoints)}
            zIndexOffset={500}
            eventHandlers={{
              click: () => onPointSelect(data),
            }}
          />
        );
      })}
    </>
  );
}

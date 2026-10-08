import React, { useMemo } from "react";
import { Marker } from "react-leaflet";
import L from "leaflet";
import type { MapConfigSummary } from "../../api";
import { TopologyDebugOptions } from "./TopologyDebugControl";

interface Props {
  config: MapConfigSummary;
  debugOptions: TopologyDebugOptions;
}

export default function ZoneLabelRenderer({ config, debugOptions }: Props) {
  if (!debugOptions.showLabels) return null;

 const zoneCenters = useMemo(() => {
  return config.zones
    .map((zone) => {
      let minLat = Infinity;
      let maxLat = -Infinity;
      let minLon = Infinity;
      let maxLon = -Infinity;
      let count = 0;

      zone.paths.forEach((path) => {
        if (!path.is_enabled) return;

        [path.start_point, path.end_point].forEach((pt) => {
          if (pt.latitude < minLat) minLat = pt.latitude;
          if (pt.latitude > maxLat) maxLat = pt.latitude;
          if (pt.longitude < minLon) minLon = pt.longitude;
          if (pt.longitude > maxLon) maxLon = pt.longitude;
        });

        count += 2;
      });

      if (count === 0) return null;

      const centerLat = (minLat + maxLat) / 2;
      const centerLon = (minLon + maxLon) / 2;
      const latSpan = maxLat - minLat;

      // Offset slightly downward so the label doesn't overlap the perimeter line
      const offsetLat = centerLat - latSpan * 0.1;

      return {
        id: zone.id,
        zoneNumber: zone.zone_number,
        name: zone.name,
        lat: offsetLat,
        lon: centerLon,
      };
    })
    .filter(
      (
        zone
      ): zone is {
        id: string;
        zoneNumber: number;
        name: string;
        lat: number;
        lon: number;
      } => zone !== null
    );
}, [config]);

  return (
    <>
      {zoneCenters.map((zone) => {
        const icon = L.divIcon({
          html: `<div style="
            background: rgba(0, 0, 0, 0.5);
            color: rgba(255, 255, 255, 0.9);
            border: 1px solid rgba(255, 255, 255, 0.2);
            border-radius: 4px;
            padding: 4px 8px;
            font-size: 11px;
            font-weight: 600;
            white-space: nowrap;
            text-align: center;
            pointer-events: none;
            backdrop-filter: blur(2px);
          ">ZONE ${zone.zoneNumber}</div>`,
          className: "pids-zone-label",
          iconSize: [60, 24],
          iconAnchor: [30, 12]
        });

        return (
          <Marker
            key={`zone-label-${zone.id}`}
            position={[zone.lat, zone.lon]}
            icon={icon}
            zIndexOffset={400}
          />
        );
      })}
    </>
  );
}

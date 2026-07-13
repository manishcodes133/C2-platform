import React from "react";
import type { MapConfigSummary } from "../../api";
import { getZoneColor } from "./ZoneRenderer";

interface Props {
  config: MapConfigSummary;
}

export default function TopologyLegend({ config }: Props) {
  if (!config.zones || config.zones.length === 0) return null;

  return (
    <div
      style={{
        position: "absolute",
        bottom: 20,
        right: 20,
        zIndex: 1000, // Above Leaflet tiles
        background: "rgba(10, 15, 30, 0.9)",
        border: "1px solid rgba(255, 255, 255, 0.1)",
        borderRadius: 8,
        padding: "12px 16px",
        boxShadow: "0 4px 12px rgba(0,0,0,0.5)",
        color: "#fff",
        fontSize: 12,
        minWidth: 150,
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: 8, letterSpacing: 0.5, opacity: 0.9 }}>
        ZONE MAPPING
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {config.zones
          .sort((a, b) => a.zone_number - b.zone_number)
          .map((zone) => {
            const color = getZoneColor(zone.zone_number);
            return (
              <div key={zone.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div
                  style={{
                    width: 12,
                    height: 12,
                    backgroundColor: color,
                    borderRadius: 2,
                    boxShadow: `0 0 6px ${color}`,
                  }}
                />
                <span>Zone {zone.zone_number}</span>
              </div>
            );
          })}
      </div>
    </div>
  );
}

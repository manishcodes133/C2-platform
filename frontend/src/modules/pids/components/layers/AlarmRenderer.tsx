import React, { useMemo } from "react";
import { Marker, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import type { PIDSAlarm } from "../../api";

interface Props {
  alarms: PIDSAlarm[];
  focusedAlarmId: string | null;
  showAllAlarms: boolean;
  onAlarmSelect: (alarm: PIDSAlarm) => void;
}

// Generate the icon dynamically based on whether it is focused
const getAlarmIcon = (isFocused: boolean) => L.divIcon({
  html: `
    <div style="
      width: 18px; height: 18px; border-radius: 50%;
      background: #ff2a2a;
      border: 2px solid #ffffff;
      ${isFocused 
        ? 'box-shadow: 0 0 12px #ff2a2a, inset 0 0 4px rgba(0,0,0,0.5); animation: pids-alarm-pulse 1.5s infinite;' 
        : 'opacity: 0.8;'}
    "></div>
    ${isFocused ? `
    <style>
      @keyframes pids-alarm-pulse {
        0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(255, 42, 42, 0.7); }
        70% { transform: scale(1.1); box-shadow: 0 0 0 15px rgba(255, 42, 42, 0); }
        100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(255, 42, 42, 0); }
      }
    </style>
    ` : ''}
  `,
  className: "pids-alarm-marker-layer",
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

// Helper function to get severity color
const getSeverityColor = (severity: string) => {
  switch (severity?.toUpperCase()) {
    case "CRITICAL": return "#ef4444";
    case "MAJOR": return "#f97316";
    case "MINOR": return "#eab308";
    default: return "#3b82f6";
  }
};

export default function AlarmRenderer({ alarms, focusedAlarmId, showAllAlarms, onAlarmSelect }: Props) {
  const map = useMap();

  // STRICT VALIDATION BOUNDARY:
  // Only render active alarms that have completely valid coordinates.
  // We exclude exactly (0, 0) because that indicates a missing GPS fix or failed topology enrichment.
  const renderableAlarms = useMemo(() => {
    return alarms.filter((a) => {
      const hasCoords = a.latitude != null && a.longitude != null;
      const isNullIsland = a.latitude === 0 && a.longitude === 0;
      return a.status === "ACTIVE" && hasCoords && !isNullIsland;
    });
  }, [alarms]);

  return (
    <>
      {renderableAlarms.map((alarm) => {
        const isFocused = alarm.id === focusedAlarmId;
        const color = getSeverityColor(alarm.severity);
        
        return (
          <Marker
            // Ensure stable unique key derived from backend identity
            key={`alarm-${alarm.id}`}
            position={[alarm.latitude as number, alarm.longitude as number]}
            icon={getAlarmIcon(isFocused)}
            zIndexOffset={isFocused ? 3000 : 2000} // Selected alarm stays on top
            eventHandlers={{
              click: () => {
                onAlarmSelect(alarm);
                // Explicit user interaction allows panning/centering
                map.setView([alarm.latitude as number, alarm.longitude as number]);
              },
            }}
          >
            {/* Show popup ONLY when the alarm is selected/focused */}
            {isFocused && (
              <Tooltip 
                permanent 
                direction="top" 
                offset={[0, -12]}
                className="pids-alarm-tooltip focused"
                opacity={1}
              >
                <div style={{ padding: "1px 4px", textAlign: "center", minWidth: "110px" }}>
                  <div style={{ fontWeight: 700, fontSize: "11px", color: color, textTransform: "uppercase" }}>
                    {alarm.alarm_type || "ALARM"}
                  </div>
                  <div style={{ fontSize: "10px", color: "#64748b", marginTop: "2px" }}>
                    {alarm.device_name || "Device"} • Pt: {alarm.point}
                  </div>
                  {alarm.location_distance_m != null && (
                    <div style={{ fontSize: "9px", color: "#94a3b8", marginTop: "1px" }}>
                      Dist: {alarm.location_distance_m.toFixed(1)}m
                    </div>
                  )}
                  <div style={{ fontSize: "8px", color: "#94a3b8", marginTop: "2px" }}>
                    LAT: {alarm.latitude?.toFixed(6)} | LON: {alarm.longitude?.toFixed(6)}
                  </div>
                </div>
              </Tooltip>
            )}
          </Marker>
        );
      })}
    </>
  );
}

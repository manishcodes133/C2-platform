import React, { useMemo } from "react";
import { Marker, useMap } from "react-leaflet";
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
        : 'opacity: 0.6;'}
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

export default function AlarmRenderer({ alarms, focusedAlarmId, showAllAlarms, onAlarmSelect }: Props) {
  const map = useMap();

  // STRICT VALIDATION BOUNDARY:
  // Only render active alarms that have completely valid coordinates.
  const renderableAlarms = useMemo(() => {
    return alarms.filter((a) => {
      // Must be active and have valid coordinates
      const isValid = a.status === "ACTIVE" && a.latitude != null && a.longitude != null;
      if (!isValid) return false;
      // Must be selected OR showAllAlarms must be ON
      return showAllAlarms || a.id === focusedAlarmId;
    });
  }, [alarms, showAllAlarms, focusedAlarmId]);

  return (
    <>
      {renderableAlarms.map((alarm) => {
        return (
          <Marker
            // Ensure stable unique key derived from backend identity
            key={`alarm-${alarm.id}`}
            position={[alarm.latitude as number, alarm.longitude as number]}
            icon={getAlarmIcon(alarm.id === focusedAlarmId)}
            zIndexOffset={alarm.id === focusedAlarmId ? 3000 : 2000} // Selected alarm stays on top
            eventHandlers={{
              click: () => {
                onAlarmSelect(alarm);
                // Explicit user interaction allows panning/centering
                map.setView([alarm.latitude as number, alarm.longitude as number]);
              },
            }}
          />
        );
      })}
    </>
  );
}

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
const getAlarmIcon = (isFocused: boolean, count: number = 1) => L.divIcon({
  html: `
    <div style="
      position: relative;
      width: 20px; height: 20px; border-radius: 50%;
      background: #ff2a2a;
      border: 2px solid #ffffff;
      display: flex; align-items: center; justify-content: center;
      ${isFocused
        ? 'box-shadow: 0 0 14px #ff2a2a, inset 0 0 4px rgba(0,0,0,0.5); animation: pids-alarm-pulse 1.5s infinite;'
        : 'opacity: 0.9; box-shadow: 0 0 6px rgba(255,42,42,0.6);'}
    ">
      ${count > 1 ? `<span style="color: #fff; font-size: 9px; font-weight: 800; line-height: 1;">${count}</span>` : ''}
    </div>
    ${isFocused ? `
    <style>
      @keyframes pids-alarm-pulse {
        0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(255, 42, 42, 0.7); }
        70% { transform: scale(1.15); box-shadow: 0 0 0 16px rgba(255, 42, 42, 0); }
        100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(255, 42, 42, 0); }
      }
    </style>
    ` : ''}
  `,
  className: "pids-alarm-marker-layer",
  iconSize: [20, 20],
  iconAnchor: [10, 10],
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
  const renderableAlarms = useMemo(() => {
    return alarms.filter((a) => {
      const hasCoords = a.latitude != null && a.longitude != null;
      const isNullIsland = a.latitude === 0 && a.longitude === 0;
      return a.status === "ACTIVE" && hasCoords && !isNullIsland;
    });
  }, [alarms]);

  // Group alarms by coordinate location to cleanly handle multiple alarms at the same physical point
  const groupedAlarms = useMemo(() => {
    const coordMap = new Map<string, PIDSAlarm[]>();
    for (const a of renderableAlarms) {
      const key = `${a.latitude?.toFixed(5)},${a.longitude?.toFixed(5)}`;
      if (!coordMap.has(key)) coordMap.set(key, []);
      coordMap.get(key)!.push(a);
    }

    return Array.from(coordMap.entries()).map(([key, list]) => ({
      key,
      alarms: list,
      latitude: list[0].latitude as number,
      longitude: list[0].longitude as number,
    }));
  }, [renderableAlarms]);

  return (
    <>
      {groupedAlarms.map((group) => {
        const focusedAlarmInGroup = group.alarms.find((a) => a.id === focusedAlarmId);
        const isFocused = !!focusedAlarmInGroup;
        const activeAlarm = focusedAlarmInGroup || group.alarms[0];
        const color = getSeverityColor(activeAlarm.severity);

        return (
          <Marker
            key={`alarm-group-${group.key}-${activeAlarm.id}`}
            position={[group.latitude, group.longitude]}
            icon={getAlarmIcon(isFocused, group.alarms.length)}
            zIndexOffset={isFocused ? 3000 : 2000}
            eventHandlers={{
              click: (e) => {
                L.DomEvent.stopPropagation(e);
                if (!isFocused) {
                  onAlarmSelect(group.alarms[0]);
                } else if (group.alarms.length > 1) {
                  // Cycle through alarms at the same point on repeated clicks
                  const currIdx = group.alarms.findIndex((a) => a.id === focusedAlarmId);
                  const nextIdx = (currIdx + 1) % group.alarms.length;
                  onAlarmSelect(group.alarms[nextIdx]);
                }
                map.setView([group.latitude, group.longitude]);
              },
            }}
          >
            {isFocused && (
              <Tooltip
                permanent
                direction="top"
                offset={[0, -14]}
                className="pids-alarm-tooltip focused"
                opacity={1}
                interactive={true}
              >
                <div style={{ padding: "3px 6px", textAlign: "center", minWidth: "130px", pointerEvents: "auto" }}>
                  <div style={{ fontWeight: 700, fontSize: "11px", color: color, textTransform: "uppercase" }}>
                    {activeAlarm.alarm_type || "ALARM"}
                  </div>
                  <div style={{ fontSize: "10px", color: "#64748b", marginTop: "2px" }}>
                    {activeAlarm.device_name || "Device"} • Pt: {activeAlarm.point}
                  </div>
                  {activeAlarm.location_distance_m != null && (
                    <div style={{ fontSize: "9px", color: "#94a3b8", marginTop: "1px" }}>
                      Dist: {activeAlarm.location_distance_m.toFixed(1)}m
                    </div>
                  )}
                  <div style={{ fontSize: "8px", color: "#94a3b8", marginTop: "2px" }}>
                    LAT: {activeAlarm.latitude?.toFixed(6)} | LON: {activeAlarm.longitude?.toFixed(6)}
                  </div>

                  {/* Multi-alarm switcher if more than one active alarm at this point */}
                  {group.alarms.length > 1 && (
                    <div style={{ marginTop: "6px", borderTop: "1px solid rgba(255,255,255,0.15)", paddingTop: "4px" }}>
                      <div style={{ fontSize: "8px", color: "#94a3b8", marginBottom: "3px" }}>
                        Alarms at Node ({group.alarms.length}):
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "3px", justifyContent: "center" }}>
                        {group.alarms.map((a, idx) => (
                          <button
                            key={a.id}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              onAlarmSelect(a);
                            }}
                            style={{
                              background: a.id === focusedAlarmId ? "#00e5ff" : "rgba(255,255,255,0.1)",
                              color: a.id === focusedAlarmId ? "#000" : "#fff",
                              border: "none",
                              borderRadius: "3px",
                              padding: "1px 4px",
                              fontSize: "8px",
                              fontWeight: a.id === focusedAlarmId ? 700 : 500,
                              cursor: "pointer",
                            }}
                          >
                            #{idx + 1} {a.alarm_type}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </Tooltip>
            )}
          </Marker>
        );
      })}
    </>
  );
}

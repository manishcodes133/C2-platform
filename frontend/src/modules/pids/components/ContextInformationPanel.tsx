import React, { useMemo } from "react";
import type { PIDSAlarm, PIDSDevice } from "../api";
import type { FocusedPoint } from "../store/pidsStore";
interface Props {
  alarm: PIDSAlarm | null;
  point: FocusedPoint | null;
  devices: PIDSDevice[];
}

export default function ContextInformationPanel({ alarm, point, devices }: Props) {

  // ALARM STATE
  if (alarm) {
    const hasLocation = alarm.latitude != null && alarm.longitude != null;
    const isAcked = !!alarm.acknowledged_at || alarm.status === "ACKNOWLEDGED";
    const isPhysicallyCleared = !!alarm.cleared_at || alarm.status === "CLEARED";

    const themeColor = (isPhysicallyCleared && isAcked) ? "#4dd884" :
                       (isPhysicallyCleared && !isAcked) ? "#f0c14b" :
                       (!isPhysicallyCleared && isAcked) ? "#f59e0b" : "#ff2a2a";

    const displayStatus = (isPhysicallyCleared && isAcked) ? "CLEARED / ACKNOWLEDGED" :
                          (isPhysicallyCleared && !isAcked) ? "CLEARED (AWAITING ACK)" :
                          (!isPhysicallyCleared && isAcked) ? "ACKNOWLEDGED" : "ACTIVE";

    const missingReason = !hasLocation 
      ? (alarm.category === "COMMUNICATION" ? "Communication alarm has no geographic position." : (alarm.category === "DIAGNOSTIC" ? "Diagnostic Alarm" : "SDK did not provide coordinates"))
      : null;

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16, height: "100%", overflowY: "auto" }}>
        {/* Section 1: Alarm Details */}
        <div style={{ backgroundColor: "rgba(255,255,255,0.03)", borderRadius: 6, padding: "12px 14px", border: `1px solid ${themeColor}4d` }}>
          <div style={{ display: "flex", alignItems: "center", marginBottom: 12 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: themeColor, marginRight: 8, boxShadow: `0 0 6px ${themeColor}` }} />
            <div style={{ fontSize: 12, fontWeight: 700, color: themeColor, textTransform: "uppercase", letterSpacing: "0.05em" }}>Alarm Details</div>
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, lineHeight: 1.6 }}>
            <tbody>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Device</td><td style={{ textAlign: "right", fontWeight: 600 }}>{alarm.device_name || "Unknown"}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Point</td><td style={{ textAlign: "right", fontWeight: 600 }}>{alarm.point}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Category</td><td style={{ textAlign: "right", fontWeight: 500 }}>{alarm.category}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Severity</td><td style={{ textAlign: "right", fontWeight: 600, color: "#ffc74a" }}>{alarm.severity}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Status</td><td style={{ textAlign: "right", fontWeight: 700, color: themeColor }}>{displayStatus}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Raised At</td><td style={{ textAlign: "right", fontWeight: 500, color: "#e2e8f0" }}>{new Date(alarm.raised_at).toLocaleTimeString()}</td></tr>
              {alarm.cleared_at && (
                <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Cleared At</td><td style={{ textAlign: "right", fontWeight: 500, color: "#e2e8f0" }}>{new Date(alarm.cleared_at).toLocaleTimeString()}</td></tr>
              )}
              {isAcked && alarm.acknowledged_at && (
                <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Acknowledged At</td><td style={{ textAlign: "right", fontWeight: 500, color: "#e2e8f0" }}>{new Date(alarm.acknowledged_at).toLocaleTimeString()}</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Section 2: Location */}
        <div style={{ backgroundColor: "rgba(255,255,255,0.03)", borderRadius: 6, padding: "12px 14px" }}>
          <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 10, color: "#a0aec0", textTransform: "uppercase", letterSpacing: "0.05em" }}>Location</div>
          {hasLocation ? (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, lineHeight: 1.6 }}>
              <tbody>
                <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Latitude</td><td style={{ textAlign: "right", fontWeight: 500, fontFamily: "monospace" }}>{alarm.latitude!.toFixed(6)}</td></tr>
                <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Longitude</td><td style={{ textAlign: "right", fontWeight: 500, fontFamily: "monospace" }}>{alarm.longitude!.toFixed(6)}</td></tr>
                <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Altitude</td><td style={{ textAlign: "right", fontWeight: 500 }}>{alarm.altitude != null ? `${alarm.altitude.toFixed(1)} m` : "—"}</td></tr>
                <tr><td style={{ color: "#a0aec0" }}>Sensor Dist.</td><td style={{ textAlign: "right", fontWeight: 500 }}>{alarm.location_distance_m != null ? `${alarm.location_distance_m.toFixed(1)} m` : "—"}</td></tr>
              </tbody>
            </table>
          ) : (
            <div style={{ fontSize: 12, color: "#ff5a5a", fontStyle: "italic", lineHeight: 1.5, marginTop: 4 }}>
              <span style={{ fontWeight: 600 }}>Unavailable:</span> {missingReason}
            </div>
          )}
        </div>
      </div>
    );
  }

  // POINT STATE
  if (point) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16, height: "100%", overflowY: "auto" }}>
        <div style={{ backgroundColor: "rgba(255,255,255,0.03)", borderRadius: 6, padding: "12px 14px", border: "1px solid rgba(77, 216, 132, 0.3)" }}>
          <div style={{ display: "flex", alignItems: "center", marginBottom: 12 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#4dd884", marginRight: 8, boxShadow: "0 0 6px #4dd884" }} />
            <div style={{ fontSize: 12, fontWeight: 700, color: "#4dd884", textTransform: "uppercase", letterSpacing: "0.05em" }}>Point Information</div>
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, lineHeight: 1.6 }}>
            <tbody>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Point Numbers</td><td style={{ textAlign: "right", fontWeight: 600 }}>{Array.from(point.pointNumbers).join(", ")}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Latitude</td><td style={{ textAlign: "right", fontWeight: 500, fontFamily: "monospace" }}>{point.latitude.toFixed(6)}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Longitude</td><td style={{ textAlign: "right", fontWeight: 500, fontFamily: "monospace" }}>{point.longitude.toFixed(6)}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Altitude</td><td style={{ textAlign: "right", fontWeight: 500 }}>{point.altitude != null ? `${point.altitude.toFixed(1)} m` : "—"}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Connected Zones</td><td style={{ textAlign: "right", fontWeight: 600 }}>{Array.from(point.pointNumbers).join(", ")}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 6 }}>Connected Paths</td><td style={{ textAlign: "right", fontWeight: 600 }}>{Array.from(point.pathNames).join(", ")}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // EMPTY STATE
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", opacity: 0.5 }}>
      <div style={{ width: 40, height: 40, borderRadius: "50%", border: "2px dashed #a0aec0", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 16 }}>
        <span style={{ fontSize: 16, color: "#a0aec0" }}>i</span>
      </div>
      <div style={{ fontSize: 13, color: "#a0aec0", fontWeight: 500 }}>No alarm or point selected.</div>
    </div>
  );
}

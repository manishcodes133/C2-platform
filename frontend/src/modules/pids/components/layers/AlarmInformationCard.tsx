import React, { useEffect, useState, useCallback, useRef } from "react";
import { useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import type { PIDSAlarm } from "../../api";
import type { AlarmGisMatch } from "../../utils/alarmGisMatcher";

interface Props {
  alarm: PIDSAlarm;
  gisMatch?: AlarmGisMatch | null;
  onClose: () => void;
}

export default function AlarmInformationCard({ alarm, onClose }: Props) {
  const map = useMap();
  const [position, setPosition] = useState({ top: -9999, left: -9999, visible: false });
  const cardRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    if (!alarm) return;

    if (alarm.latitude == null || alarm.longitude == null) {
      // Fallback position for missing coordinates
      setPosition({ top: 20, left: map.getSize().x - 450 - 20, visible: true });
      return;
    }

    const latLng = L.latLng(alarm.latitude, alarm.longitude);
    const containerPos = map.latLngToContainerPoint(latLng);
    
    // Initial offset to the right of the point
    let left = containerPos.x + 20;
    let top = containerPos.y - 40;

    const size = map.getSize();
    const CARD_WIDTH = 450; // Wide horizontal layout
    const CARD_HEIGHT = cardRef.current ? cardRef.current.clientHeight : 220;

    // Boundary checks
    if (left + CARD_WIDTH > size.x - 20) {
      // Not enough space on the right, place on the left
      left = containerPos.x - CARD_WIDTH - 20;
    }
    
    if (top < 20) {
      top = 20;
    } else if (top + CARD_HEIGHT > size.y - 20) {
      top = size.y - CARD_HEIGHT - 20;
    }

    setPosition({ top, left, visible: true });
  }, [alarm, map]);

  useEffect(() => {
    updatePosition();
    const timer = setTimeout(updatePosition, 10);
    return () => clearTimeout(timer);
  }, [updatePosition, alarm]);

  useMapEvents({
    move: updatePosition,
    zoom: updatePosition,
    click: () => {
      onClose();
    }
  });

  if (!alarm) return null;

  const hasLocation = alarm.latitude != null && alarm.longitude != null;
  const missingReason = !hasLocation 
    ? (alarm.category === "DIAGNOSTIC" ? "Diagnostic Alarm" : "SDK did not provide coordinates")
    : null;

  return (
    <div
      ref={cardRef}
      style={{
        position: "absolute",
        top: position.top,
        left: position.left,
        zIndex: 1000,
        width: 450,
        display: "flex",
        flexDirection: "column",
        backgroundColor: "rgba(18, 25, 38, 0.85)", // dark dashboard background with glassmorphism
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        border: "1px solid #ff2a2a", // red border for alarm
        borderRadius: 8,
        boxShadow: "0 8px 32px rgba(255, 42, 42, 0.15)", // soft red shadow
        pointerEvents: "auto",
        opacity: position.visible ? 1 : 0,
        transform: position.visible ? "scale(1)" : "scale(0.95)",
        transition: "all 0.15s ease-out", // Animate transitions smoothly
        color: "#ffffff",
        fontFamily: "'Inter', 'Segoe UI', sans-serif",
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", padding: "12px 16px 8px 16px", borderBottom: "1px solid rgba(255,42,42,0.3)" }}>
        <div style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#ff2a2a", marginRight: 10, boxShadow: "0 0 6px #ff2a2a" }} />
        <h3 style={{ margin: 0, fontSize: 13, fontWeight: 700, letterSpacing: "0.05em", color: "#ff2a2a", textTransform: "uppercase" }}>
          ALARM INFORMATION
        </h3>
      </div>

      {/* Body - Two Columns */}
      <div style={{ padding: "16px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        
        {/* Column 1: Alarm Details */}
        <div style={{ backgroundColor: "rgba(255,255,255,0.03)", borderRadius: 6, padding: "12px 14px" }}>
          <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 10, color: "#a0aec0", textTransform: "uppercase", letterSpacing: "0.05em" }}>Alarm Details</div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, lineHeight: 1.6 }}>
            <tbody>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Device</td><td style={{ textAlign: "right", fontWeight: 600 }}>{alarm.device_name || "Unknown"}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Point</td><td style={{ textAlign: "right", fontWeight: 600 }}>{alarm.point}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Severity</td><td style={{ textAlign: "right", fontWeight: 600, color: "#ffc74a" }}>{alarm.severity}</td></tr>
              <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Status</td><td style={{ textAlign: "right", fontWeight: 700, color: "#ff2a2a" }}>{alarm.status.toUpperCase()}</td></tr>
              <tr><td style={{ color: "#a0aec0" }}>Timestamp</td><td style={{ textAlign: "right", fontWeight: 500, color: "#e2e8f0" }}>{new Date(alarm.raised_at).toLocaleTimeString()}</td></tr>
            </tbody>
          </table>
        </div>

        {/* Column 2: Location */}
        <div style={{ backgroundColor: "rgba(255,255,255,0.03)", borderRadius: 6, padding: "12px 14px" }}>
          <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 10, color: "#a0aec0", textTransform: "uppercase", letterSpacing: "0.05em" }}>Location</div>
          {hasLocation ? (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, lineHeight: 1.6 }}>
              <tbody>
                <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Latitude</td><td style={{ textAlign: "right", fontWeight: 500, fontFamily: "monospace" }}>{alarm.latitude!.toFixed(6)}</td></tr>
                <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Longitude</td><td style={{ textAlign: "right", fontWeight: 500, fontFamily: "monospace" }}>{alarm.longitude!.toFixed(6)}</td></tr>
                <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Altitude</td><td style={{ textAlign: "right", fontWeight: 500 }}>{alarm.altitude != null ? `${alarm.altitude.toFixed(1)} m` : "—"}</td></tr>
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
      
      {/* Absolute close button */}
      <button 
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        style={{
          position: "absolute",
          top: 10,
          right: 12,
          background: "transparent",
          border: "none",
          color: "#a0aec0",
          cursor: "pointer",
          fontSize: 16,
          lineHeight: 1,
          padding: 4,
        }}
        onMouseEnter={(e) => e.currentTarget.style.color = "#ffffff"}
        onMouseLeave={(e) => e.currentTarget.style.color = "#a0aec0"}
      >
        &times;
      </button>
    </div>
  );
}

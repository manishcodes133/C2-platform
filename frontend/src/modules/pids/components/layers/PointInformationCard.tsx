import React, { useEffect, useState, useCallback, useRef } from "react";
import { useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import type { MergedPointData } from "./PointRenderer";

interface Props {
  point: MergedPointData;
  onClose: () => void;
}

export default function PointInformationCard({ point, onClose }: Props) {
  const map = useMap();
  const [position, setPosition] = useState({ top: -9999, left: -9999, visible: false });
  const cardRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    if (!point) return;

    const latLng = L.latLng(point.latitude, point.longitude);
    const containerPos = map.latLngToContainerPoint(latLng);
    
    // Initial offset to the right of the point
    let left = containerPos.x + 20;
    let top = containerPos.y - 40; // slightly above to align with point visually

    const size = map.getSize();
    const CARD_WIDTH = 320;
    
    // Estimate card height or use a fixed max
    // Since it's dynamic, we can use clientHeight if mounted, else estimate
    const CARD_HEIGHT = cardRef.current ? cardRef.current.clientHeight : 250;

    // Boundary checks
    if (left + CARD_WIDTH > size.x - 20) {
      // Not enough space on the right, place on the left
      left = containerPos.x - CARD_WIDTH - 20;
    }
    
    if (top < 20) {
      // Near top edge, shift down
      top = 20;
    } else if (top + CARD_HEIGHT > size.y - 20) {
      // Near bottom edge, shift up
      top = size.y - CARD_HEIGHT - 20;
    }

    setPosition({ top, left, visible: true });
  }, [point, map]);

  useEffect(() => {
    // Initial position calculation needs a micro-delay to let React render the DOM node 
    // so we can get its true clientHeight if possible.
    updatePosition();
    const timer = setTimeout(updatePosition, 10);
    return () => clearTimeout(timer);
  }, [updatePosition, point]);

  useMapEvents({
    move: updatePosition,
    zoom: updatePosition,
    click: () => {
      // Clicking elsewhere on the map closes the card
      onClose();
    }
  });

  if (!point) return null;

  const sortedPoints = Array.from(point.pointNumbers).sort((a, b) => a - b);
  const lowestPointNumber = sortedPoints[0];

  return (
    <div
      ref={cardRef}
      style={{
        position: "absolute",
        top: position.top,
        left: position.left,
        zIndex: 1000,
        width: 320,
        backgroundColor: "rgba(18, 25, 38, 0.85)", // dark dashboard background with glassmorphism
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        border: "1px solid #1e88e5", // blue border matching theme
        borderRadius: 8,
        boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
        padding: "16px",
        pointerEvents: "auto",
        opacity: position.visible ? 1 : 0,
        transform: position.visible ? "scale(1)" : "scale(0.95)",
        transition: "opacity 0.2s ease-out, transform 0.2s ease-out",
        color: "#ffffff",
        fontFamily: "'Inter', 'Segoe UI', sans-serif",
      }}
      onClick={(e) => {
        // Prevent map clicks from triggering when clicking inside the card
        e.stopPropagation();
      }}
    >
      <div style={{ display: "flex", alignItems: "center", marginBottom: 16, borderBottom: "1px solid rgba(255,255,255,0.1)", paddingBottom: 10 }}>
        <div style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#4dd884", marginRight: 10, boxShadow: "0 0 6px #4dd884" }} />
        <h3 style={{ margin: 0, fontSize: 13, fontWeight: 700, letterSpacing: "0.05em", color: "#00e5ff", textTransform: "uppercase" }}>
          POINT INFORMATION
        </h3>
      </div>

      <div style={{ backgroundColor: "rgba(255,255,255,0.03)", borderRadius: 6, padding: 12, marginBottom: 12 }}>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12, color: "#ffffff" }}>
          Point {lowestPointNumber}
        </div>
        
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, lineHeight: 1.6 }}>
          <tbody>
            <tr>
              <td style={{ color: "#a0aec0", paddingBottom: 4 }}>Device</td>
              <td style={{ textAlign: "right", fontWeight: 600, color: "#ffffff", paddingBottom: 4 }}>Not Assigned</td>
            </tr>
            <tr>
              <td style={{ color: "#a0aec0", paddingBottom: 4 }}>Zone</td>
              <td style={{ textAlign: "right", fontWeight: 600, color: "#ffffff", paddingBottom: 4 }}>Zone {Array.from(point.zones).join(", ")}</td>
            </tr>
            <tr>
              <td style={{ color: "#a0aec0", paddingBottom: 4 }}>Latitude</td>
              <td style={{ textAlign: "right", fontWeight: 500, color: "#e2e8f0", paddingBottom: 4, fontFamily: "monospace" }}>{point.latitude.toFixed(6)}</td>
            </tr>
            <tr>
              <td style={{ color: "#a0aec0", paddingBottom: 4 }}>Longitude</td>
              <td style={{ textAlign: "right", fontWeight: 500, color: "#e2e8f0", paddingBottom: 4, fontFamily: "monospace" }}>{point.longitude.toFixed(6)}</td>
            </tr>
            <tr>
              <td style={{ color: "#a0aec0", paddingBottom: 4 }}>Altitude</td>
              <td style={{ textAlign: "right", fontWeight: 500, color: "#e2e8f0", paddingBottom: 4 }}>{point.altitude.toFixed(1)} m</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div style={{ backgroundColor: "rgba(255,255,255,0.03)", borderRadius: 6, padding: 12 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, lineHeight: 1.6 }}>
          <tbody>
            <tr>
              <td style={{ color: "#a0aec0", paddingBottom: 4, width: "50%" }}>Connected Paths</td>
              <td style={{ textAlign: "right", fontWeight: 600, color: "#ffffff", paddingBottom: 4 }}>{point.connectedPathCount}</td>
            </tr>
            <tr>
              <td style={{ color: "#a0aec0", paddingBottom: 4 }}>Logical Points</td>
              <td style={{ textAlign: "right", fontWeight: 500, color: "#e2e8f0", paddingBottom: 4 }}>
                {sortedPoints.map(p => `Point ${p}`).join(", ")}
              </td>
            </tr>
            <tr>
              <td style={{ color: "#a0aec0" }}>Status</td>
              <td style={{ textAlign: "right", fontWeight: 600, color: "#4dd884" }}>Enabled</td>
            </tr>
          </tbody>
        </table>
      </div>
      
      {/* Absolute close button */}
      <button 
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        style={{
          position: "absolute",
          top: 12,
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

/**
 * AlertLayer — pulsing red circles for CRITICAL / HIGH threat tracks.
 * Separate from MarkerLayer so it can be toggled independently.
 */
import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import type { RadarTrack } from "./useRadarWebSocket";

interface Props {
  tracks:  Map<string, RadarTrack>;
  visible: boolean;
}

export default function AlertLayer({ tracks, visible }: Props) {
  const map      = useMap();
  const circlesRef = useRef<Map<string, L.Circle>>(new Map());

  useEffect(() => {
    if (!visible) {
      circlesRef.current.forEach((c) => map.removeLayer(c));
      circlesRef.current.clear();
      return;
    }

    const existing = circlesRef.current;

    // Remove circles for non-critical tracks
    existing.forEach((circle, tid) => {
      const t = tracks.get(tid);
      if (!t || (t.threat_level !== "CRITICAL" && t.threat_level !== "HIGH")) {
        map.removeLayer(circle);
        existing.delete(tid);
      }
    });

    // Add / update alert circles
    tracks.forEach((track) => {
      if (track.threat_level !== "CRITICAL" && track.threat_level !== "HIGH") return;

      const color  = track.threat_level === "CRITICAL" ? "#ef4444" : "#f97316";
      const radius = track.threat_level === "CRITICAL" ? 600 : 400;

      if (existing.has(track.track_id)) {
        existing.get(track.track_id)!.setLatLng([track.lat, track.lon]);
      } else {
        const circle = L.circle([track.lat, track.lon], {
          radius,
          color,
          weight: 1.5,
          fillColor: color,
          fillOpacity: 0.08,
          dashArray: track.threat_level === "CRITICAL" ? "6 4" : undefined,
          className: track.threat_level === "CRITICAL" ? "tac-alert-pulse" : undefined,
        });
        circle.addTo(map);
        existing.set(track.track_id, circle);
      }
    });
  }, [tracks, visible, map]);

  useEffect(() => () => {
    circlesRef.current.forEach((c) => map.removeLayer(c));
    circlesRef.current.clear();
  }, [map]);

  return null;
}

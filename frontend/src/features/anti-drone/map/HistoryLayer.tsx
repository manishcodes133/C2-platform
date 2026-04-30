/**
 * HistoryLayer — draws fading polyline trails for each track.
 * Uses L.Polyline with opacity gradient segments.
 * Older segments are more transparent — creates a "comet tail" effect.
 */
import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import type { RadarTrack } from "./useRadarWebSocket";

interface Props {
  tracks:  Map<string, RadarTrack>;
  visible: boolean;
}

const THREAT_COLOR: Record<string, string> = {
  LOW:      "#4ade80",
  MEDIUM:   "#fbbf24",
  HIGH:     "#f97316",
  CRITICAL: "#ef4444",
};

export default function HistoryLayer({ tracks, visible }: Props) {
  const map      = useMap();
  const linesRef = useRef<Map<string, L.LayerGroup>>(new Map());

  useEffect(() => {
    if (!visible) {
      linesRef.current.forEach((g) => map.removeLayer(g));
      linesRef.current.clear();
      return;
    }

    const existing = linesRef.current;

    // Remove stale trails
    existing.forEach((group, tid) => {
      if (!tracks.has(tid)) {
        map.removeLayer(group);
        existing.delete(tid);
      }
    });

    // Draw / update trails
    tracks.forEach((track) => {
      const path = track.path;
      if (path.length < 2) return;

      const color = THREAT_COLOR[track.threat_level] ?? "#4ade80";

      // Remove old group for this track
      if (existing.has(track.track_id)) {
        map.removeLayer(existing.get(track.track_id)!);
      }

      const group = L.layerGroup();

      // Draw segments with fading opacity
      const n = path.length;
      for (let i = 1; i < n; i++) {
        const opacity = 0.08 + (i / n) * 0.72;  // 0.08 (oldest) → 0.80 (newest)
        const weight  = i === n - 1 ? 2.5 : 1.5;
        L.polyline(
          [[path[i - 1][0], path[i - 1][1]], [path[i][0], path[i][1]]],
          { color, weight, opacity, lineCap: "round", lineJoin: "round" },
        ).addTo(group);
      }

      group.addTo(map);
      existing.set(track.track_id, group);
    });
  }, [tracks, visible, map]);

  useEffect(() => () => {
    linesRef.current.forEach((g) => map.removeLayer(g));
    linesRef.current.clear();
  }, [map]);

  return null;
}

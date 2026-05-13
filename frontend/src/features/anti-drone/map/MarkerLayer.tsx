/**
 * MarkerLayer — renders all live radar tracks as tactical markers.
 * Uses L.Marker directly (imperative) for zero-re-render performance.
 * Smooth position interpolation via requestAnimationFrame.
 */
import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import type { RadarTrack } from "./useRadarWebSocket";
import { makeDroneIcon, injectMapStyles } from "./markerIcons";

interface Props {
  tracks:        Map<string, RadarTrack>;
  lockedId:      string | null;
  onSelect:      (id: string) => void;
  visible:       boolean;
  isDark:        boolean;
}

const INTERP_DURATION = 250; // ms for smooth movement

export default function MarkerLayer({ tracks, lockedId, onSelect, visible }: Props) {
  const map        = useMap();
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const rafRef     = useRef<number | null>(null);
  const tracksRef  = useRef(tracks);
  tracksRef.current = tracks;

  useEffect(() => { injectMapStyles(); }, []);

  // ── Animation loop ────────────────────────────────────────────────────────
  useEffect(() => {
    let startTime: number | null = null;

    const animate = (ts: number) => {
      if (!startTime) startTime = ts;
      const progress = Math.min((ts - startTime) / INTERP_DURATION, 1);
      const eased    = 1 - Math.pow(1 - progress, 3); // ease-out cubic

      tracksRef.current.forEach((track) => {
        const marker = markersRef.current.get(track.track_id);
        if (!marker) return;
        const lat = track.prevLat + (track.lat - track.prevLat) * eased;
        const lon = track.prevLon + (track.lon - track.prevLon) * eased;
        marker.setLatLng([lat, lon]);
      });

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(animate);
      } else {
        startTime = null;
      }
    };

    rafRef.current = requestAnimationFrame(animate);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [tracks]); // re-trigger on each track update

  // ── Marker sync ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!visible) {
      markersRef.current.forEach((m) => map.removeLayer(m));
      markersRef.current.clear();
      return;
    }

    const existing = markersRef.current;
    const incoming = tracks;

    // Remove stale markers
    existing.forEach((marker, tid) => {
      if (!incoming.has(tid)) {
        map.removeLayer(marker);
        existing.delete(tid);
      }
    });

    // Add / update markers
    incoming.forEach((track) => {
      const isLocked  = track.track_id === lockedId;
      const icon      = makeDroneIcon(
        track.threat_level,
        track.heading,
        isLocked,
        false,
        track.is_approaching,
      );

      if (existing.has(track.track_id)) {
        const m = existing.get(track.track_id)!;
        m.setIcon(icon);
        // Tooltip content update
        m.getTooltip()?.setContent(_tooltipContent(track));
      } else {
        const marker = L.marker([track.lat, track.lon], { icon, zIndexOffset: isLocked ? 1000 : 0 });
        marker.bindTooltip(_tooltipContent(track), {
          permanent: false,
          direction: "top",
          className: "tac-tooltip",
          offset: [0, -14],
        });
        marker.bindPopup(_popupContent(track), { className: "tac-popup", maxWidth: 240 });
        marker.on("click", () => onSelect(track.track_id));
        marker.addTo(map);
        existing.set(track.track_id, marker);
      }
    });
  }, [tracks, lockedId, visible, map, onSelect]);

  // Cleanup on unmount
  useEffect(() => () => {
    markersRef.current.forEach((m) => map.removeLayer(m));
    markersRef.current.clear();
  }, [map]);

  return null;
}

function _tooltipContent(t: RadarTrack): string {
  const threatColor = { LOW: "#4ade80", MEDIUM: "#fbbf24", HIGH: "#f97316", CRITICAL: "#ef4444" }[t.threat_level] ?? "#d0e8f8";
  return `<b style="color:${threatColor}">${t.track_id}</b><br/>
    ${t.speed_kmh.toFixed(0)} km/h · ${t.altitude.toFixed(0)} m<br/>
    <span style="color:${threatColor}">${t.threat_level}</span>`;
}

function _popupContent(t: RadarTrack): string {
  const threatColor = { LOW: "#4ade80", MEDIUM: "#fbbf24", HIGH: "#f97316", CRITICAL: "#ef4444" }[t.threat_level] ?? "#d0e8f8";
  const sources = t.sources.join(" + ").toUpperCase();
  const anomalyHtml = t.anomalies.length
    ? `<div style="color:#f97316;margin-top:4px;font-size:9px">⚠ ${t.anomalies.slice(-2).join("<br/>⚠ ")}</div>`
    : "";
  return `
    <div style="font-family:monospace;font-size:11px;line-height:1.7;color:#d0e8f8;min-width:180px">
      <div style="font-size:13px;font-weight:700;color:${threatColor};margin-bottom:4px">${t.track_id}</div>
      <div>Type: <b>${t.drone_type}</b></div>
      <div>Status: <b style="color:${threatColor}">${t.status}</b></div>
      <div>Threat: <b style="color:${threatColor}">${t.threat_level}</b></div>
      <div>Speed: <b>${t.speed_kmh.toFixed(0)} km/h</b></div>
      <div>Alt: <b>${t.altitude.toFixed(0)} m</b></div>
      <div>Heading: <b>${t.heading.toFixed(0)}°</b></div>
      <div>Distance: <b>${(t.distance_m / 1000).toFixed(2)} km</b></div>
      <div>Sources: <b style="color:#00e5ff">${sources}</b></div>
      <div style="font-size:9px;color:#5a7a94;margin-top:2px">
        ${t.lat.toFixed(5)}, ${t.lon.toFixed(5)}
      </div>
      ${t.is_approaching ? '<div style="color:#ef4444;font-size:9px">⚠ APPROACHING BASE</div>' : ""}
      ${t.in_restricted_zone ? '<div style="color:#ef4444;font-size:9px;font-weight:700">🚨 RESTRICTED ZONE</div>' : ""}
      ${anomalyHtml}
    </div>`;
}

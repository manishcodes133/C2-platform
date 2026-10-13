/**
 * TacticalMapView — Military-grade real-time radar tracking map
 * 
 * Features:
 *   - Live tracks from WebSocket (/anti-drone/ws/fusion)
 *   - Smooth marker interpolation (no jumps)
 *   - Fading track trails
 *   - Alert circles for CRITICAL/HIGH threats
 *   - Restricted zone overlays
 *   - Layer toggle control
 *   - Target focus mode (click → zoom + highlight)
 *   - Dark/light tile switching
 *   - Debug overlay
 *   - Demo mode fallback (uses DroneTarget array)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, useMap, Circle, Marker, Tooltip } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import type { DroneTarget } from "../useAntiDroneData";
import { useRadarWebSocket, demoTargetToTrack, type RadarTrack, type RadarEvent } from "./useRadarWebSocket";
import MarkerLayer  from "./MarkerLayer";
import HistoryLayer from "./HistoryLayer";
import AlertLayer   from "./AlertLayer";
import LayerControl, { type LayerState } from "./LayerControl";
import { makeBaseIcon, injectMapStyles } from "./markerIcons";

// ── Constants ─────────────────────────────────────────────────────────────────
const BASE_LAT = 12.9716;
const BASE_LON = 77.5946;

const RESTRICTED_ZONES = [
  { lat: BASE_LAT,         lon: BASE_LON,          radius: 500,  name: "COMMAND CENTER" },
  { lat: BASE_LAT + 0.02,  lon: BASE_LON + 0.01,   radius: 300,  name: "RADAR SITE"     },
  { lat: BASE_LAT - 0.01,  lon: BASE_LON + 0.03,   radius: 400,  name: "COMMS TOWER"    },
];

const TILE_DARK  = "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";
const TILE_LIGHT = "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";

// ── Props ─────────────────────────────────────────────────────────────────────
interface Props {
  demoTargets:  DroneTarget[];
  lockedTarget: string | null;
  onLockTarget: (id: string) => void;
  isLive:       boolean;
  isDark:       boolean;
  hideRadarLayers?: boolean;
  children?:    React.ReactNode;
}

// ── Map invalidate on resize ──────────────────────────────────────────────────
function MapResizer() {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    const t1 = setTimeout(() => map.invalidateSize(), 100);
    const t2 = setTimeout(() => map.invalidateSize(), 300);
    const t3 = setTimeout(() => map.invalidateSize(), 600);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [map]);

  // Also invalidate on window resize
  useEffect(() => {
    const handler = () => map.invalidateSize();
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, [map]);

  return null;
}

// ── Focus controller ──────────────────────────────────────────────────────────
function FocusController({ focusTrack }: { focusTrack: RadarTrack | null }) {
  const map = useMap();
  useEffect(() => {
    if (focusTrack) {
      map.flyTo([focusTrack.lat, focusTrack.lon], 14, { duration: 0.8 });
    }
  }, [focusTrack, map]);
  return null;
}

// ── Auto viewport controller (fits bounds to active tracks on load) ────────────
function AutoViewportController({ tracks }: { tracks: Map<string, RadarTrack> }) {
  const map = useMap();
  const hasFittedRef = useRef(false);

  useEffect(() => {
    if (hasFittedRef.current || tracks.size === 0) return;
    const validCoords: [number, number][] = [];
    tracks.forEach((t) => {
      if (
        Number.isFinite(t.lat) &&
        Number.isFinite(t.lon) &&
        (t.lat !== 0 || t.lon !== 0) &&
        t.lat >= -90 &&
        t.lat <= 90 &&
        t.lon >= -180 &&
        t.lon <= 180
      ) {
        validCoords.push([t.lat, t.lon]);
      }
    });
    if (validCoords.length > 0) {
      const bounds = L.latLngBounds(validCoords);
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
      hasFittedRef.current = true;
    }
  }, [tracks, map]);

  return null;
}

// ── Main component ────────────────────────────────────────────────────────────
export default function TacticalMapView({
  demoTargets,
  lockedTarget,
  onLockTarget,
  isLive,
  isDark,
  hideRadarLayers = false,
  children,
}: Props) {
  injectMapStyles();

  const [layers, setLayers] = useState<LayerState>({
    tracks: true, trails: true, alerts: true, zones: true, base: true, grid: false,
  });
  const [selectedId, setSelectedId]   = useState<string | null>(null);
  const [focusTrack, setFocusTrack]   = useState<RadarTrack | null>(null);
  const [debugMode, setDebugMode]     = useState(false);
  const [updateHz, setUpdateHz]       = useState(0);
  const updateCountRef = useRef(0);
  const lastHzRef      = useRef(Date.now());

  // ── Live WebSocket data ───────────────────────────────────────────────────
  const { tracks: liveTracks, events, status } = useRadarWebSocket(isLive);

  // ── Merge demo + live ─────────────────────────────────────────────────────
  const tracks: Map<string, RadarTrack> = useMemo(() => {
    if (isLive) return liveTracks;
    const m = new Map<string, RadarTrack>();
    demoTargets.forEach((t) => m.set(t.id, demoTargetToTrack(t)));
    return m;
  }, [isLive, liveTracks, demoTargets]);

  // Track update frequency
  useEffect(() => {
    updateCountRef.current += 1;
    const now = Date.now();
    const elapsed = (now - lastHzRef.current) / 1000;
    if (elapsed >= 1) {
      setUpdateHz(Math.round(updateCountRef.current / elapsed));
      updateCountRef.current = 0;
      lastHzRef.current = now;
    }
  }, [tracks]);

  // ── Target selection ──────────────────────────────────────────────────────
  const handleSelect = useCallback((id: string) => {
    setSelectedId(id);
    onLockTarget(id);
    const t = tracks.get(id);
    if (t) setFocusTrack(t);
  }, [tracks, onLockTarget]);

  // Sync locked target from parent
  useEffect(() => {
    if (lockedTarget && lockedTarget !== selectedId) {
      setSelectedId(lockedTarget);
      const t = tracks.get(lockedTarget);
      if (t) setFocusTrack(t);
    }
  }, [lockedTarget, tracks, selectedId]);

  // ── Stats ─────────────────────────────────────────────────────────────────
  const criticalCount = useMemo(() =>
    [...tracks.values()].filter((t) => t.threat_level === "CRITICAL").length,
  [tracks]);

  const highCount = useMemo(() =>
    [...tracks.values()].filter((t) => t.threat_level === "HIGH").length,
  [tracks]);

  // ── Tile URL ──────────────────────────────────────────────────────────────
  const tileUrl = isDark ? TILE_DARK : TILE_LIGHT;

  // ── Colors ────────────────────────────────────────────────────────────────
  const bg     = isDark ? "#020810" : "#f0f6fc";
  const border = isDark ? "#12344d" : "#c8d8e8";
  const text   = isDark ? "#d0e8f8" : "#0b1e2d";
  const muted  = isDark ? "#5a7a94" : "#4a657a";
  const accent = isDark ? "#00e5ff" : "#0066aa";

  return (
    <div style={{
      background: bg, border: `1px solid ${border}`, borderRadius: 10,
      overflow: "hidden", display: "flex", flexDirection: "column", height: "100%",
    }}>
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div style={{
        padding: "8px 14px", borderBottom: `1px solid ${border}`,
        background: isDark ? "rgba(0,229,255,0.04)" : "var(--ad-panel-alt)",
        display: "flex", alignItems: "center", gap: 10, flexShrink: 0, flexWrap: "wrap",
      }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: accent, boxShadow: `0 0 6px ${accent}` }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: text, letterSpacing: "1px" }}>
          TACTICAL MAP
        </span>
        <span style={{ fontSize: 9, color: muted }}>ANTI-DRONE RADAR</span>

        {!hideRadarLayers && (
          <>
            {/* Status badges */}
            <div style={{ display: "flex", gap: 5, marginLeft: 4 }}>
              {isLive && (
                <span style={{ fontSize: 8, fontWeight: 700, color: status === "live" ? "#4ade80" : "#ef4444", background: (status === "live" ? "#4ade80" : "#ef4444") + "15", border: `1px solid ${(status === "live" ? "#4ade80" : "#ef4444")}40`, padding: "1px 6px", borderRadius: 3 }}>
                  WS: {status.toUpperCase()}
                </span>
              )}
              {criticalCount > 0 && (
                <span style={{ fontSize: 8, fontWeight: 700, color: "#ef4444", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.4)", padding: "1px 6px", borderRadius: 3, animation: "adBlink 0.6s ease-in-out infinite" }}>
                  {criticalCount} CRITICAL
                </span>
              )}
              {highCount > 0 && (
                <span style={{ fontSize: 8, fontWeight: 700, color: "#f97316", background: "rgba(249,115,22,0.15)", border: "1px solid rgba(249,115,22,0.4)", padding: "1px 6px", borderRadius: 3 }}>
                  {highCount} HIGH
                </span>
              )}
            </div>

            {/* Stats */}
            <div style={{ display: "flex", gap: 14, marginLeft: "auto" }}>
              {[
                { label: "TRACKS",   value: tracks.size,    color: accent },
                { label: "CRITICAL", value: criticalCount,  color: "#ef4444" },
                { label: "HIGH",     value: highCount,       color: "#f97316" },
              ].map(({ label, value, color }: { label: string; value: number; color: string }) => (
                <div key={label} style={{ textAlign: "center" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color, lineHeight: 1 }}>{value}</div>
                  <div style={{ fontSize: 8, color: muted, marginTop: 1 }}>{label}</div>
                </div>
              ))}
            </div>

            {/* Debug toggle */}
            <button onClick={() => setDebugMode((v) => !v)} style={{
              padding: "2px 8px", borderRadius: 4, fontSize: 8, fontWeight: 700, cursor: "pointer",
              border: `1px solid ${debugMode ? accent + "80" : border}`,
              background: debugMode ? accent + "15" : "transparent",
              color: debugMode ? accent : muted,
            }}>DBG</button>
          </>
        )}
      </div>

      {/* ── Map ────────────────────────────────────────────────────────── */}
      <div style={{ flex: 1, position: "relative", minHeight: 300 }}>
        <div style={{ position: "absolute", inset: 0 }}>
          <MapContainer
            center={[BASE_LAT, BASE_LON]}
            zoom={12}
            style={{ width: "100%", height: "100%" }}
            zoomControl={true}
            attributionControl={false}
          >
          <MapResizer />
          <FocusController focusTrack={focusTrack} />
          <AutoViewportController tracks={tracks} />

          <TileLayer url={tileUrl} />

          {children}

          {/* Restricted zones */}
          {!hideRadarLayers && layers.zones && RESTRICTED_ZONES.map((z) => (
            <Circle key={z.name}
              center={[z.lat, z.lon]}
              radius={z.radius}
              pathOptions={{ color: "#fbbf24", weight: 1.5, fillColor: "#fbbf24", fillOpacity: 0.06, dashArray: "6 4" }}
            >
              <Tooltip permanent direction="center" className="tac-tooltip" offset={[0, 0]}>
                <span style={{ fontSize: 8, color: "#fbbf24" }}>{z.name}</span>
              </Tooltip>
            </Circle>
          ))}

          {/* Base marker */}
          {!hideRadarLayers && layers.base && (
            <Marker position={[BASE_LAT, BASE_LON]} icon={makeBaseIcon()}>
              <Tooltip permanent direction="top" className="tac-tooltip" offset={[0, -18]}>
                <span style={{ color: "#a78bfa", fontSize: 9 }}>BASE</span>
              </Tooltip>
            </Marker>
          )}

          {/* Track trails */}
          {!hideRadarLayers && <HistoryLayer tracks={tracks} visible={layers.trails} />}

          {/* Alert circles */}
          {!hideRadarLayers && <AlertLayer tracks={tracks} visible={layers.alerts} />}

          {/* Live markers */}
          {!hideRadarLayers && (
            <MarkerLayer
              tracks={tracks}
              lockedId={selectedId ?? lockedTarget}
              onSelect={handleSelect}
              visible={layers.tracks}
              isDark={isDark}
            />
          )}
        </MapContainer>
        </div>{/* end absolute map wrapper */}

        {/* Layer control overlay */}
        {!hideRadarLayers && <LayerControl layers={layers} onChange={setLayers} isDark={isDark} />}

        {/* Debug overlay */}
        {debugMode && (
          <div style={{
            position: "absolute", bottom: 12, left: 12, zIndex: 1000,
            background: isDark ? "rgba(5,11,20,0.92)" : "rgba(240,246,252,0.95)",
            border: `1px solid ${border}`, borderRadius: 6,
            padding: "8px 12px", fontSize: 9, fontFamily: "monospace", color: text,
            maxWidth: 220, maxHeight: 180, overflowY: "auto",
          }}>
            <div style={{ color: accent, fontWeight: 700, marginBottom: 4 }}>DEBUG</div>
            <div>Tracks: {tracks.size} | Hz: {updateHz}</div>
            <div>WS: {status} | Mode: {isLive ? "LIVE" : "SIMULATOR"}</div>
            {[...tracks.values()].slice(0, 4).map((t) => (
              <div key={t.track_id} style={{ marginTop: 2, color: muted }}>
                {t.track_id}: {t.lat.toFixed(4)},{t.lon.toFixed(4)} {t.threat_level}
              </div>
            ))}
          </div>
        )}

        {/* Recent events ticker */}
        {!hideRadarLayers && events.length > 0 && (
          <div style={{
            position: "absolute", bottom: 12, left: debugMode ? 250 : 12, right: 200, zIndex: 1000,
            background: isDark ? "rgba(5,11,20,0.88)" : "rgba(240,246,252,0.92)",
            border: `1px solid ${border}`, borderRadius: 6,
            padding: "5px 10px", fontSize: 9, fontFamily: "monospace",
            display: "flex", gap: 8, overflow: "hidden",
          }}>
            {events.slice(0, 3).map((ev: RadarEvent, i: number) => {
              const c = ev.severity === "CRITICAL" ? "#ef4444" : ev.severity === "HIGH" ? "#f97316" : ev.severity === "MEDIUM" ? "#fbbf24" : "#4ade80";
              return (
                <span key={i} style={{ color: c, whiteSpace: "nowrap" }}>
                  [{ev.event}] {ev.track_id} {ev.detail?.slice(0, 30)}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

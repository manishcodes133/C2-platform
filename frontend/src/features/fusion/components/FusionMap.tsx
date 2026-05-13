/**
 * Unified C2 Map — shows all layers: radar coverage, RF lines, drone targets,
 * assets, vehicles, personnel, geo-fences.
 */
import React, { useEffect, useRef } from "react";
import { MapContainer, TileLayer, Circle, Marker, Popup, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { FusedTarget } from "../fusionEngine";
import type { Asset, Vehicle, Person, GeoFence } from "../../tracking/useTrackingData";
import type { RadarState } from "../../anti-drone/useAntiDroneData";
import { systemColor } from "../../df-intelligence/utils/triangulation";

const C = { bg: "#060d1a", border: "#0e2a45", cyan: "#00e5ff" };

const FENCE_COLOR: Record<string, string> = { restricted: "#ef4444", safe: "#4ade80", alert: "#fbbf24" };
const THREAT_COLOR: Record<string, string> = { CRITICAL: "#ef4444", HIGH: "#f97316", MEDIUM: "#fbbf24", LOW: "#4ade80" };

function makeIcon(color: string, blink: boolean, size = 14, shape: "circle" | "diamond" | "cross" = "circle") {
  let svg = "";
  if (shape === "diamond") {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><polygon points="9,1 17,9 9,17 1,9" fill="${color}" stroke="white" stroke-width="1.5"/></svg>`;
  } else if (shape === "cross") {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 18 18"><line x1="2" y1="2" x2="16" y2="16" stroke="${color}" stroke-width="3"/><line x1="16" y1="2" x2="2" y2="16" stroke="${color}" stroke-width="3"/></svg>`;
  } else {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size/2}" cy="${size/2}" r="${size/2-1}" fill="${color}" stroke="white" stroke-width="1.5"/></svg>`;
  }
  return L.divIcon({ html: svg, className: blink ? "tk-blink" : "", iconSize: [size, size], iconAnchor: [size/2, size/2] });
}

function injectStyles() {
  if (document.getElementById("fusion-map-styles")) return;
  const s = document.createElement("style");
  s.id = "fusion-map-styles";
  s.textContent = `
    @keyframes tkBlink{0%,100%{opacity:1}50%{opacity:0.15}}
    .tk-blink{animation:tkBlink 0.6s ease-in-out infinite}
    @keyframes dfDash{to{stroke-dashoffset:-20}}
    .df-line{animation:dfDash 1.2s linear infinite}
  `;
  document.head.appendChild(s);
}

interface Props {
  fused:    FusedTarget[];
  assets:   Asset[];
  vehicles: Vehicle[];
  people:   Person[];
  fences:   GeoFence[];
  radar:    RadarState;
  systemIds: string[];
}

function MapLayers({ fused, assets, vehicles, people, fences, radar, systemIds }: Props) {
  const map = useMap();
  const groupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => { injectStyles(); }, []);

  // Auto-pan to highest-threat target
  useEffect(() => {
    const critical = fused.find((f) => f.threatLevel === "CRITICAL" || f.confidence >= 80);
    if (critical) map.panTo([critical.lat, critical.lon], { animate: true, duration: 0.8 });
  }, [fused.filter((f) => f.confidence >= 80).length]); // eslint-disable-line

  // Draw RF bearing lines via canvas layer
  useEffect(() => {
    if (groupRef.current) map.removeLayer(groupRef.current);
    const group = L.layerGroup().addTo(map);
    groupRef.current = group;

    fused.forEach((t) => {
      if (t.doa === undefined || isNaN(t.doa)) return;
      const color = THREAT_COLOR[t.threatLevel];
      const rad   = (t.doa * Math.PI) / 180;
      const len   = 0.03;
      const endLat = t.lat + len * Math.cos(rad);
      const endLon = t.lon + len * Math.sin(rad);
      const line = L.polyline([[t.lat, t.lon], [endLat, endLon]], { color, weight: 2, dashArray: "6 4", opacity: 0.7 });
      line.on("add", () => { const el = (line as any)._path as SVGPathElement; if (el) el.classList.add("df-line"); });
      line.addTo(group);
    });

    return () => { map.removeLayer(group); };
  }, [fused, map]);

  const BASE_LAT = 12.9716, BASE_LON = 77.5946;

  return (
    <>
      {/* Radar coverage circle */}
      <Circle center={[BASE_LAT, BASE_LON]} radius={radar.range * 1000}
        pathOptions={{ color: "#00e5ff", weight: 1, fillOpacity: 0.03, dashArray: "6 4" }} />

      {/* Geo-fences */}
      {fences.map((f) => (
        <Circle key={f.id} center={[f.lat, f.lon]} radius={f.radiusKm * 1000}
          pathOptions={{ color: FENCE_COLOR[f.type], weight: 1.5, fillOpacity: 0.05, dashArray: "5 4" }}>
          <Popup><div style={{ background: "#0b1a2e", color: "#c8dff0", padding: 6, borderRadius: 4, fontSize: 11 }}><b style={{ color: FENCE_COLOR[f.type] }}>{f.name}</b><br />{f.type.toUpperCase()}</div></Popup>
        </Circle>
      ))}

      {/* Fused drone targets — smoothed position + predicted path */}
      {fused.map((t) => {
        const color = THREAT_COLOR[t.threatLevel];
        const isLocked = t.status === "LOCKED" || t.confidence >= 80;
        const displayLat = t.smoothedLat ?? t.lat;
        const displayLon = t.smoothedLon ?? t.lon;
        return (
          <React.Fragment key={t.id}>
            {/* Predicted trajectory — dashed purple */}
            {t.predictedPath.length > 1 && (
              <Polyline
                positions={[[displayLat, displayLon], ...t.predictedPath]}
                pathOptions={{ color: "#a78bfa", weight: 1.5, dashArray: "4 4", opacity: 0.6 }}
              />
            )}
            <Circle center={[displayLat, displayLon]} radius={300}
              pathOptions={{ color, weight: 1, fillOpacity: 0.08 }} />
            <Marker position={[displayLat, displayLon]} icon={makeIcon(color, isLocked, 16, "cross")}>
              <Popup>
                <div style={{ background: "#0b1a2e", color: "#c8dff0", padding: 8, borderRadius: 6, fontSize: 11, minWidth: 180 }}>
                  <b style={{ color }}>{t.id}</b> — {t.type}<br />
                  Conf: <b>{t.confidence}%</b> · {t.status}<br />
                  Threat: <b style={{ color }}>{t.threatLevel}</b><br />
                  Behavior: <b style={{ color: "#a78bfa" }}>{t.behavior}</b><br />
                  Sources: {t.sources.join(", ")}<br />
                  {t.frequency && <>Freq: {t.frequency}<br /></>}
                  {t.anomalies.length > 0 && <><b style={{ color: "#fbbf24" }}>⚠ {t.anomalies[0]}</b><br /></>}
                  {t.action && <b style={{ color: "#fbbf24" }}>→ {t.action}</b>}
                </div>
              </Popup>
            </Marker>
          </React.Fragment>
        );
      })}

      {/* Assets — yellow */}
      {assets.map((a) => (
        <Marker key={a.id} position={[a.lat, a.lon]} icon={makeIcon(a.status === "LOST" ? "#ef4444" : "#facc15", a.status === "LOST")}>
          <Popup><div style={{ background: "#0b1a2e", color: "#c8dff0", padding: 6, borderRadius: 4, fontSize: 11 }}><b style={{ color: "#facc15" }}>{a.id}</b><br />{a.name} · {a.status}</div></Popup>
        </Marker>
      ))}

      {/* Vehicles — green diamonds + path */}
      {vehicles.map((v) => (
        <React.Fragment key={v.id}>
          {v.path.length > 1 && <Polyline positions={v.path} pathOptions={{ color: v.status === "OVERSPEED" ? "#ef4444" : "#4ade80", weight: 1.5, opacity: 0.4 }} />}
          <Marker position={[v.lat, v.lon]} icon={makeIcon(v.status === "OVERSPEED" ? "#ef4444" : "#4ade80", v.status === "OVERSPEED", 16, "diamond")}>
            <Popup><div style={{ background: "#0b1a2e", color: "#c8dff0", padding: 6, borderRadius: 4, fontSize: 11 }}><b style={{ color: "#4ade80" }}>{v.id}</b><br />{v.name}<br />{v.speed.toFixed(0)} km/h · {v.status}</div></Popup>
          </Marker>
        </React.Fragment>
      ))}

      {/* Personnel — blue */}
      {people.map((p) => (
        <Marker key={p.id} position={[p.lat, p.lon]} icon={makeIcon(p.sosActive ? "#ef4444" : "#60a5fa", p.sosActive)}>
          <Popup><div style={{ background: "#0b1a2e", color: "#c8dff0", padding: 6, borderRadius: 4, fontSize: 11 }}><b style={{ color: "#60a5fa" }}>{p.id}</b><br />{p.name} · {p.status}{p.sosActive && <><br /><b style={{ color: "#ef4444" }}>⚠ SOS</b></>}</div></Popup>
        </Marker>
      ))}
    </>
  );
}

export default function FusionMap(props: Props) {
  const center: [number, number] = [12.9716, 77.5946];
  return (
    <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0, flexWrap: "wrap" }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: C.cyan, boxShadow: `0 0 6px ${C.cyan}` }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>UNIFIED OPERATIONAL PICTURE</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 10, flexWrap: "wrap" }}>
          {[["Drone", "#ef4444"], ["Asset", "#facc15"], ["Vehicle", "#4ade80"], ["Personnel", "#60a5fa"], ["Radar", "#00e5ff"], ["Restricted", "#ef4444"]].map(([l, c]) => (
            <div key={l as string} style={{ display: "flex", alignItems: "center", gap: 3 }}>
              <div style={{ width: 6, height: 6, borderRadius: "50%", background: c as string }} />
              <span style={{ fontSize: 8, color: c as string, fontFamily: "monospace" }}>{l}</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <MapContainer center={center} zoom={12} style={{ width: "100%", height: "100%" }} zoomControl>
          <TileLayer url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png" attribution="" />
          <MapLayers {...props} />
        </MapContainer>
      </div>
    </div>
  );
}

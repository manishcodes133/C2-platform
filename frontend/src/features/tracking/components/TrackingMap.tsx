import React, { useEffect, useRef } from "react";
import { MapContainer, TileLayer, Circle, Marker, Popup, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Asset, Vehicle, Person, GeoFence } from "../useTrackingData";

const C = { bg: "#060d1a", border: "#0e2a45", cyan: "#00e5ff", muted: "#7a9ab8" };

const FENCE_COLOR: Record<string, string> = { restricted: "#ef4444", safe: "#4ade80", alert: "#fbbf24" };

function makeIcon(color: string, blink: boolean, shape: "circle" | "diamond" = "circle") {
  const size = 14;
  const svg = shape === "diamond"
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><polygon points="10,1 19,10 10,19 1,10" fill="${color}" stroke="white" stroke-width="1.5" opacity="${blink ? "0.9" : "1"}"/></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1}" fill="${color}" stroke="white" stroke-width="1.5"/></svg>`;
  return L.divIcon({ html: svg, className: blink ? "tk-blink" : "", iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}

interface Props {
  assets: Asset[];
  vehicles: Vehicle[];
  people: Person[];
  fences: GeoFence[];
}

function MapContent({ assets, vehicles, people, fences }: Props) {
  const map = useMap();

  // Inject blink animation once
  useEffect(() => {
    const s = document.createElement("style");
    s.textContent = `@keyframes tkBlink{0%,100%{opacity:1}50%{opacity:0.2}} .tk-blink{animation:tkBlink 0.7s ease-in-out infinite}`;
    document.head.appendChild(s);
  }, []);

  return (
    <>
      {/* Geo-fences */}
      {fences.map((f) => (
        <Circle key={f.id} center={[f.lat, f.lon]} radius={f.radiusKm * 1000}
          pathOptions={{ color: FENCE_COLOR[f.type], weight: 1.5, fillOpacity: 0.06, dashArray: "6 4" }}>
          <Popup><div style={{ background: "#0b1a2e", color: "#c8dff0", padding: 6, borderRadius: 4, fontSize: 11 }}><b style={{ color: FENCE_COLOR[f.type] }}>{f.name}</b><br />{f.type.toUpperCase()} · r={f.radiusKm} km</div></Popup>
        </Circle>
      ))}

      {/* Asset markers — yellow */}
      {assets.map((a) => (
        <Marker key={a.id} position={[a.lat, a.lon]} icon={makeIcon(a.status === "LOST" ? "#ef4444" : a.status === "IDLE" ? "#fbbf24" : "#facc15", a.status === "LOST")}>
          <Popup><div style={{ background: "#0b1a2e", color: "#c8dff0", padding: 6, borderRadius: 4, fontSize: 11 }}><b style={{ color: "#facc15" }}>{a.id}</b><br />{a.name}<br />Status: {a.status}<br />Batt: {a.battery}%</div></Popup>
        </Marker>
      ))}

      {/* Vehicle markers — green/white + path */}
      {vehicles.map((v) => (
        <React.Fragment key={v.id}>
          {v.path.length > 1 && <Polyline positions={v.path} pathOptions={{ color: v.status === "OVERSPEED" ? "#ef4444" : "#4ade80", weight: 1.5, opacity: 0.5 }} />}
          <Marker position={[v.lat, v.lon]} icon={makeIcon(v.status === "OVERSPEED" ? "#ef4444" : v.status === "STOPPED" ? "#fbbf24" : "#4ade80", v.status === "OVERSPEED", "diamond")}>
            <Popup><div style={{ background: "#0b1a2e", color: "#c8dff0", padding: 6, borderRadius: 4, fontSize: 11 }}><b style={{ color: "#4ade80" }}>{v.id}</b><br />{v.name}<br />Speed: {v.speed.toFixed(0)} km/h<br />Fuel: {v.fuel.toFixed(0)}%<br />Status: {v.status}</div></Popup>
          </Marker>
        </React.Fragment>
      ))}

      {/* People markers — blue */}
      {people.map((p) => (
        <React.Fragment key={p.id}>
          {p.path.length > 1 && <Polyline positions={p.path} pathOptions={{ color: "#60a5fa", weight: 1, opacity: 0.4 }} />}
          <Marker position={[p.lat, p.lon]} icon={makeIcon(p.sosActive ? "#ef4444" : p.status === "IN_DANGER" ? "#f97316" : "#60a5fa", p.sosActive)}>
            <Popup><div style={{ background: "#0b1a2e", color: "#c8dff0", padding: 6, borderRadius: 4, fontSize: 11 }}><b style={{ color: "#60a5fa" }}>{p.id}</b><br />{p.name}<br />Role: {p.role}<br />Status: {p.status}<br />Batt: {p.battery.toFixed(0)}%{p.sosActive && <><br /><b style={{ color: "#ef4444" }}>⚠ SOS ACTIVE</b></>}</div></Popup>
          </Marker>
        </React.Fragment>
      ))}
    </>
  );
}

export default function TrackingMap({ assets, vehicles, people, fences }: Props) {
  const center: [number, number] = [12.9716, 77.5946];

  return (
    <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0, flexWrap: "wrap" }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: C.cyan, boxShadow: `0 0 6px ${C.cyan}` }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>TACTICAL TRACKING MAP</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 10, flexWrap: "wrap" }}>
          {[["Assets", "#facc15"], ["Vehicles", "#4ade80"], ["Personnel", "#60a5fa"], ["Restricted", "#ef4444"], ["Safe Zone", "#4ade80"]].map(([l, c]) => (
            <div key={l as string} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <div style={{ width: 7, height: 7, borderRadius: "50%", background: c as string }} />
              <span style={{ fontSize: 9, color: c as string, fontFamily: "monospace" }}>{l}</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <MapContainer center={center} zoom={12} style={{ width: "100%", height: "100%" }} zoomControl>
          <TileLayer url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png" attribution="" />
          <MapContent assets={assets} vehicles={vehicles} people={people} fences={fences} />
        </MapContainer>
      </div>
    </div>
  );
}

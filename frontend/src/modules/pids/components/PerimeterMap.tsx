/**
 * Perimeter Map — react-leaflet powered map used inside the Overview tab.
 * Pins are colour-coded by device status; devices with active alarms pulse.
 * The map centers/zooms to the device set on mount and whenever a
 * `focusedDeviceId` becomes available (e.g. after clicking an alarm).
 */

import { useEffect, useMemo, useRef } from "react";
import L, { LatLngExpression } from "leaflet";
import {
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
  ZoomControl,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";

import type { PIDSDevice } from "../api";

const DEFAULT_CENTER: LatLngExpression = [28.6139, 77.209];
const DEFAULT_ZOOM = 13;

const BASEMAP =
  "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";

function markerHtml(color: string, pulse: boolean): string {
  return `
    <div style="
      width:16px;height:16px;border-radius:50%;
      background:${color};
      border:2px solid rgba(0,0,0,0.6);
      box-shadow:0 0 8px ${color};
      ${pulse ? "animation: pids-map-pulse 1.2s infinite;" : ""}
    "></div>
    <style>
      @keyframes pids-map-pulse {
        0%,100% { transform: scale(1);   opacity: 1;   }
        50%     { transform: scale(1.4); opacity: 0.7; }
      }
    </style>
  `;
}

function statusColor(status: string, hasAlarm: boolean): string {
  if (hasAlarm) return "#ff5a5a";
  switch (status) {
    case "warning":
      return "#ffc74a";
    case "offline":
      return "#8f97a8";
    case "alarm":
      return "#ff5a5a";
    default:
      return "#4dd884";
  }
}

function makeIcon(status: string, hasAlarm: boolean): L.DivIcon {
  return L.divIcon({
    html: markerHtml(statusColor(status, hasAlarm), hasAlarm),
    className: "pids-map-marker",
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

function FitToDevices({ devices }: { devices: PIDSDevice[] }) {
  const map = useMap();
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current) return;
    const pts = devices
      .filter((d) => d.latitude != null && d.longitude != null)
      .map(
        (d) => [d.latitude as number, d.longitude as number] as [number, number],
      );
    if (pts.length === 0) return;
    fitted.current = true;
    if (pts.length === 1) map.setView(pts[0], 15);
    else map.fitBounds(L.latLngBounds(pts).pad(0.2));
  }, [devices, map]);
  return null;
}

function FocusOn({
  device,
}: {
  device: PIDSDevice | null;
}) {
  const map = useMap();
  useEffect(() => {
    if (!device || device.latitude == null || device.longitude == null) return;
    map.setView([device.latitude, device.longitude], 17, { animate: true });
  }, [device, map]);
  return null;
}

interface Props {
  devices: PIDSDevice[];
  alarmedDeviceIds: Set<string>;
  focusedDevice: PIDSDevice | null;
  onSelectDevice?: (id: string) => void;
}

export default function PerimeterMap({
  devices,
  alarmedDeviceIds,
  focusedDevice,
  onSelectDevice,
}: Props) {
  const geoDevices = useMemo(
    () =>
      devices.filter(
        (d) => d.latitude != null && d.longitude != null,
      ),
    [devices],
  );

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        zoomControl={false}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer url={BASEMAP} />
        <ZoomControl position="topright" />
        <FitToDevices devices={devices} />
        <FocusOn device={focusedDevice} />

        {geoDevices.map((d) => (
          <Marker
            key={d.id}
            position={[d.latitude as number, d.longitude as number]}
            icon={makeIcon(d.status, alarmedDeviceIds.has(d.id))}
            eventHandlers={{
              click: () => onSelectDevice?.(d.id),
            }}
          >
            <Popup>
              <div style={{ fontSize: 12 }}>
                <div style={{ fontWeight: 600 }}>{d.name}</div>
                <div style={{ opacity: 0.8 }}>
                  {d.model} · addr {d.address}
                </div>
                <div style={{ opacity: 0.6, marginTop: 4 }}>
                  {d.status.toUpperCase()}
                </div>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      {geoDevices.length === 0 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              background: "rgba(0,0,0,0.65)",
              padding: "10px 14px",
              borderRadius: 6,
              fontSize: 11,
              color: "#fff",
              letterSpacing: 0.4,
            }}
          >
            No geo-located devices yet. Add coordinates in Settings ▸ Devices.
          </div>
        </div>
      )}
    </div>
  );
}

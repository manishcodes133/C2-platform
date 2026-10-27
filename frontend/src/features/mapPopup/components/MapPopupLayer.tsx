import { memo, useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import { Marker, useMap } from "react-leaflet";
import { useMapPopupStore } from "../store/mapPopupStore";
import { SEVERITY_COLOR, SEVERITY_RANK, buildGroups } from "../utils";
import type { PopupSeverity } from "../../../types/mapPopup";

/** Minimum zoom when the operator asks to centre on an alert. */
const CENTER_MIN_ZOOM = 14;

const iconCache = new Map<string, L.DivIcon>();

const pulseIcon = (severity: PopupSeverity, count: number): L.DivIcon => {
  const cacheKey = `${severity}:${count}`;
  const cached = iconCache.get(cacheKey);
  if (cached) return cached;
  const color = SEVERITY_COLOR[severity];
  const icon = L.divIcon({
    className: "map-popup-marker",
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `
      <div style="position:relative;width:34px;height:34px">
        <span style="position:absolute;inset:0;border-radius:50%;background:${color};opacity:.45;animation:mapPopupPulse 1.6s ease-out infinite"></span>
        <span style="position:absolute;left:9px;top:9px;width:16px;height:16px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 0 8px ${color}"></span>
        ${
          count > 1
            ? `<span style="position:absolute;right:-6px;top:-6px;min-width:16px;height:16px;padding:0 3px;border-radius:8px;background:#0f172a;color:#fff;font:700 10px/16px sans-serif;text-align:center;border:1px solid ${color}">${count}</span>`
            : ""
        }
      </div>`,
  });
  iconCache.set(cacheKey, icon);
  return icon;
};

interface PopupMarkerProps {
  groupKey: string;
  lat: number;
  lon: number;
  severity: PopupSeverity;
  count: number;
}

/**
 * One marker per pop-up group. Memoised on its own primitives, so an unrelated
 * alert arriving re-renders only the markers whose position, severity or count
 * actually changed; react-leaflet then mutates the existing Leaflet marker
 * instead of recreating it.
 */
const PopupMarker = memo(function PopupMarker({ groupKey, lat, lon, severity, count }: PopupMarkerProps) {
  const position = useMemo<[number, number]>(() => [lat, lon], [lat, lon]);
  const handlers = useMemo(
    () => ({
      click: () => {
        const store = useMapPopupStore.getState();
        store.setPanelOpen(true);
        store.requestFocus(groupKey);
      },
    }),
    [groupKey],
  );
  return (
    <Marker
      position={position}
      icon={pulseIcon(severity, count)}
      zIndexOffset={1000 + SEVERITY_RANK[severity] * 100}
      eventHandlers={handlers}
    />
  );
});

/**
 * Pulsing severity-coloured markers for pop-up alerts, rendered inside an
 * existing react-leaflet map (as a MapContainer child). Alerts with no known
 * location get no pin — they live in the panel only.
 *
 * The layer never moves the map on its own. The view changes only when the
 * operator clicks an alert (panel row or marker), via `focusRequest`.
 */
export default function MapPopupLayer() {
  const map = useMap();
  const alerts = useMapPopupStore((s) => s.alerts);
  const focusRequest = useMapPopupStore((s) => s.focusRequest);
  const groups = useMemo(() => buildGroups(alerts), [alerts]);
  const groupsRef = useRef(groups);
  groupsRef.current = groups;

  useEffect(() => {
    if (!focusRequest) return;
    const loc = groupsRef.current.find((g) => g.key === focusRequest.groupKey)?.latest.location;
    if (!loc || loc.lat === null || loc.lon === null) return;
    // setView (not flyTo): flyTo zooms out mid-flight and reloads hundreds of tiles.
    map.setView([loc.lat, loc.lon], Math.max(map.getZoom(), CENTER_MIN_ZOOM), { animate: true, duration: 0.6 });
    // Only an operator click (a new focusRequest) may move the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.seq, map]);

  return (
    <>
      {groups.map((group) => {
        const loc = group.latest.location;
        if (group.latest.location_unknown || !loc || loc.lat === null || loc.lon === null) return null;
        return (
          <PopupMarker
            key={group.key}
            groupKey={group.key}
            lat={loc.lat}
            lon={loc.lon}
            severity={group.severity}
            count={group.count}
          />
        );
      })}
    </>
  );
}

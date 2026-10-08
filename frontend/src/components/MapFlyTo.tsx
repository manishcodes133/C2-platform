import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";

interface MapFlyToProps {
  location: {
    lat: number;
    lng: number;
    zoom?: number;
  } | null;
}

export default function MapFlyTo({
  location,
}: MapFlyToProps) {
  const map = useMap();
  const lastFlownLocationRef = useRef<string | null>(null);

  useEffect(() => {
    if (!location) {
      lastFlownLocationRef.current = null;
      return;
    }

    const lat = Number(location.lat);
    const lng = Number(location.lng);
    const zoom = Number(location.zoom ?? 18);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    ) {
      return;
    }

    const key = `${lat.toFixed(6)},${lng.toFixed(6)},${zoom}`;
    if (lastFlownLocationRef.current === key) {
      return; // Already flown to this location, do not shake or repeat animation
    }
    lastFlownLocationRef.current = key;

    map.flyTo(
      [lat, lng],
      zoom,
      {
        animate: true,
        duration: 1.0,
      },
    );
  }, [location, map]);

  return null;
}
import { useEffect } from "react";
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

  useEffect(() => {
    if (!location) {
      return;
    }

    const lat = Number(location.lat);
    const lng = Number(location.lng);
    const zoom = Number(location.zoom ?? 18);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    ) {
      console.warn(
        "[MapFlyTo] Invalid location:",
        location,
      );
      return;
    }

    console.log("[MapFlyTo] Flying to:", {
      lat,
      lng,
      zoom,
    });

    map.flyTo(
      [lat, lng],
      zoom,
      {
        animate: true,
        duration: 1.5,
      },
    );
  }, [location, map]);

  return null;
}
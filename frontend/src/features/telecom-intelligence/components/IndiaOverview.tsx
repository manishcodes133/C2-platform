import { useEffect } from "react";
import { useMap } from "react-leaflet";

/** Overview of India — MapView otherwise starts on Delhi at street zoom. */
export const INDIA_BOUNDS: [number, number][] = [[6, 68], [36, 98]];

/** Fits the map to India once on mount; later pans/fits by the page are unaffected. */
export default function IndiaOverview() {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(INDIA_BOUNDS, { animate: false });
  }, [map]);
  return null;
}

import { useEffect } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet.heat";

type HeatPoint = [number, number, number];

interface RFHeatmapProps {
  points: HeatPoint[];
  /** Geographic radius of one heat blob. Converted to pixels at every zoom so
   *  the heat covers the same ground area (and stays inside the triangle). */
  radiusMeters?: number;
}

export default function RFHeatmap({
  points,
  radiusMeters,
}: RFHeatmapProps) {

  const map = useMap();

  useEffect(() => {

    if (!map || points.length === 0) {
      return;
    }

    // leaflet.heat scales every point's intensity by 1 / 2^(maxZoom - zoom).
    // With a fixed maxZoom of 17 a handful of points at city zoom is worth
    // ~1/64 of its weight and renders invisible. Tracking the current zoom
    // keeps the intensity at its real value at every zoom level.
    const lat = points[0][0];
    const pixelRadius = () => {
      if (!radiusMeters || radiusMeters <= 0) return 35;
      const metersPerPixel =
        (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, map.getZoom());
      return Math.max(3, Math.min(60, radiusMeters / metersPerPixel));
    };

    const heatLayer = (L as any).heatLayer(
      points,
      {
        radius: pixelRadius(),
        blur: pixelRadius(),
        maxZoom: Math.round(map.getZoom()),
        max: 1.0,
        minOpacity: 0.35,
      }
    );

    const syncZoom = () => {
      const r = pixelRadius();
      heatLayer.setOptions({ maxZoom: Math.round(map.getZoom()), radius: r, blur: r });
    };
    map.on("zoomend", syncZoom);

    heatLayer.addTo(map);

    return () => {
      map.off("zoomend", syncZoom);
      map.removeLayer(heatLayer);
    };

  }, [map, points, radiusMeters]);

  return null;
}

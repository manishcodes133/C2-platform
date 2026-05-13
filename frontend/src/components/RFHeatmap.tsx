import { useEffect } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet.heat";

type HeatPoint = [number, number, number];

interface RFHeatmapProps {
  points: HeatPoint[];
}

export default function RFHeatmap({
  points,
}: RFHeatmapProps) {

  const map = useMap();

  useEffect(() => {

    if (!map || points.length === 0) {
      return;
    }

    const heatLayer = (L as any).heatLayer(
      points,
      {
        radius: 35,
        blur: 25,
        maxZoom: 17,
        max: 1.0,
      }
    );

    heatLayer.addTo(map);

    return () => {
      map.removeLayer(heatLayer);
    };

  }, [map, points]);

  return null;
}
import { useEffect } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet-ellipse";

type Props = {
  center: [number, number];
  semiMajorAxis: number;
  semiMinorAxis: number;
  angle: number;
  pathOptions?: any;
};

export default function Ellipse({
  center,
  semiMajorAxis,
  semiMinorAxis,
  angle,
  pathOptions,
}: Props) {

  const map = useMap();

  useEffect(() => {

    // @ts-ignore
    const ellipse = L.ellipse(
      center,
      [
        semiMajorAxis,
        semiMinorAxis,
      ],
      angle,
      pathOptions
    );

    ellipse.addTo(map);

    return () => {
      map.removeLayer(ellipse);
    };

  }, [
    center,
    semiMajorAxis,
    semiMinorAxis,
    angle,
  ]);

  return null;
}
import React from "react";
import { TileLayer } from "react-leaflet";
import { BASE_MAP_OPTIONS } from "./mapViewConfig";
import { BingTileLayer } from "./MapView";

/**
 * Renders whichever base map tile source is selected, using the same
 * BASE_MAP_OPTIONS catalog (OSM, OpenTopo, Google Road/Satellite, Bing Road,
 * Carto, offline tiles) as the main Operator Map. Kept as its own component
 * so any Leaflet map in the app can reuse the exact same tile sources
 * without duplicating the dark/light URL and Bing quadkey logic.
 */
interface BaseMapLayerProps {
  baseMapId: string;
  mode?: "light" | "dark";
  onTileError?: () => void;
  onTileLoad?: () => void;
}

export const BaseMapLayer: React.FC<BaseMapLayerProps> = ({
  baseMapId,
  mode = "light",
  onTileError = () => {},
  onTileLoad = () => {},
}) => {
  const selectedBaseMap =
    BASE_MAP_OPTIONS.find((option) => option.id === baseMapId) ?? BASE_MAP_OPTIONS[0];
  const selectedBaseMapUrl =
    mode === "dark" && selectedBaseMap.darkUrl ? selectedBaseMap.darkUrl : selectedBaseMap.url;
  const selectedBaseMapClassName =
    mode === "dark" && selectedBaseMap.useDarkFilter ? "map-tiles-dark-filter" : undefined;

  if (selectedBaseMap.requiresQuadKey) {
    return (
      <BingTileLayer
        key={`${selectedBaseMap.id}-${mode}`}
        option={selectedBaseMap}
        url={selectedBaseMapUrl}
        className={selectedBaseMapClassName}
        onTileError={onTileError}
        onTileLoad={onTileLoad}
      />
    );
  }

  return (
    <TileLayer
      key={`${selectedBaseMap.id}-${mode}`}
      attribution={selectedBaseMap.attribution}
      url={selectedBaseMapUrl}
      subdomains={selectedBaseMap.subdomains}
      maxZoom={selectedBaseMap.maxZoom}
      className={selectedBaseMapClassName}
      eventHandlers={{
        tileerror: onTileError,
        tileload: onTileLoad,
      }}
    />
  );
};

export default BaseMapLayer;

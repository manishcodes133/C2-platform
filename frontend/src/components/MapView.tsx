import { getWsBaseUrl } from "../api/endpoints";
import { getOfflineMaps, type OfflineMapConfig } from '../api/offlineMaps';
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import MapPopupLayer from "../features/mapPopup/components/MapPopupLayer";
import L from "leaflet";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Tooltip,
  Circle,
  CircleMarker,
  Polygon,
  Polyline,
  ScaleControl,
  useMap,
  Pane,
  useMapEvents,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet-draw";
import "leaflet-draw/dist/leaflet.draw.css";
import type { AssetRecord } from "../api/assets";
import type { AlertRecord } from "../api/alerts";
import type { HeatCell, RFSignal, TriangulationResult } from "../api/rf";
import type { TcpClientStatus } from "../api/tcpListener";
import type { CoveragePoint } from "../api/planning";
import { useTheme } from "../context/ThemeContext";
import RFHeatmap from "./RFHeatmap";
import "leaflet-ellipse";

import {
  ASSET_TYPE_ORDER,
  ASSET_TYPE_SETTINGS,
  BASE_MAP_OPTIONS,
  DEFAULT_DF_RANGE_COLOR,
  DEFAULT_JAMMER_POPUP_ALPHA,
  DEFAULT_JAMMER_POPUP_CONTROL_STATE,
  DEFAULT_JAMMER_RANGE_COLOR,
  DF_RANGE_COLOR_KEY,
  DRAW_SHAPES_STORAGE_KEY,
  GAIN_OPTIONS,
  JAMMER_POPUP_ALPHA_KEY,
  JAMMER_RANGE_COLOR_KEY,
  JAMMER_RANGE_SPOKE_COUNT,
  JAMMER_SIGNAL_RING_COUNT,
  MAP_NODE_LABELS_VISIBLE_KEY,
  MAP_SAVED_VIEW_KEY,
  MAP_DF_INFO_PINNED_KEY,
  MAP_TOOLBAR_PINNED_KEY,
  MAX_JAMMER_POPUP_ALPHA,
  MIN_JAMMER_POPUP_ALPHA,
  MODULE_ID_OPTIONS,
  OFFLINE_GRID_TILE_DATA_URI,
  TCP_DF_LINE_DISTANCE_METERS,
  type AssetTypeSettings,
  type BaseMapOption,
  type DrawShapeType,
  type JammerPopupControlState,
  type PersistedDrawShape,
  type SavedMapView,
  JAMMING_CODE_OPTIONS,
  DELHI_CENTER,
  DEFAULT_ASSET_COLOR,
  TRIANGULATION_RAY_COLORS,
} from "./mapViewConfig";
import {
  buildAssetIcon,
  buildPointDetails,
  destinationPointFromBearing,
  extractTcpBearing,
  getAssetCircleRadiusMeters,
  getAssetTypeSettings,
  getBearingDegrees,
  getHeatCellColor,
  isJammerAssetType,
  isDfIntelligenceAssetType,
  toQuadKey,
} from "./mapViewUtils";
import MapOverlaysPanel from "./MapOverlaysPanel";
import MapFlyTo from "./MapFlyTo";
import AntennaPositionerControl from "./jammer/AntennaPositionerControl";
import { apuApi } from "../api/apuApi";
import {
  Save,
  RotateCcw,
  Crosshair,
  Radio,
  AlertTriangle,
  GitBranch,
  Eye,
  EyeOff,
  MessageSquare,
  Layers,
  Palette,
  Ruler,
  ZoomIn,
  ZoomOut,
  Spline,
  Pentagon,
  Circle as CircleIcon,
  MapPin,
  Edit2,
  Trash2,
  Maximize2,
  Minimize2,
  Pin,
  PinOff,
  Route,
  Plus,
  Minus,
  GripVertical,
  Clock,
  Check,
  ChevronDown,
} from "lucide-react";

import "leaflet-ellipse";

// import { triangulate,
//   getBearingLine,
//   systemColor,type Station } from "../features/df-intelligence/utils/triangulation";

import { useDFContextSafe as useDFContext } from "../features/df-intelligence/context/DFContext";

import {
  computeBearingLineIntersections,
  getBearingLine,
  systemColor,
  type Station
} from "../features/df-intelligence/utils/triangulation";

import type { DroneTarget } from "../features/anti-drone/useAntiDroneData";
import { processActiveIntersections } from "../features/df-intelligence/services/dfIntersectionLifecycle";
// // ...
// type Props = {
//   // ... existing props ...
//   radarTracks?: (DroneTarget & { radarId?: string })[];
// };

import { RADAR_COLORS } from "../features/anti-drone/radar/useMultiRadar";




const ASSET_ICON_COLOR_OVERRIDES_KEY =
  "ui.operator.map.assetIconColorOverrides";

// Stable empty references so memoised DF derivations don't recompute every render.
const EMPTY_SYSTEM_IDS: string[] = [];
const EMPTY_LATEST_BY_SYSTEM: Record<string, any> = {};

type Props = {
  assets?: AssetRecord[];
  alerts?: AlertRecord[];
  signals?: RFSignal[];
  tcpRecentMessages?: TcpClientStatus["recent_messages"];
  radarTracks?: (DroneTarget & { radarId?: string })[];
  heatCells?: HeatCell[];
  coveragePoints?: CoveragePoint[];
  triangulation?: TriangulationResult | null;
  assetConnectionMode?: "none" | "mesh";
  mapHeight?: string;
  showOnlyDirectionFinders?: boolean;
  jammerLifecycleByAssetId?: Record<string, string>;
  jammerActionInProgressId?: string | null;
  onJammerToggle?: (
    assetId: string,
    nextAction: "start" | "stop",
    config?: JammerControlConfig,
  ) => void;
  initialShowAlerts?: boolean;
  initialShowSignals?: boolean;
  dfBearingLines?: {
    key: string;
    positions: [number, number][];
    bearing: number;
    power: number;
    timestamp: string;
  }[];

  dfSensorMarkers?: {
    id: string;
    latitude: number;
    longitude: number;
    name: string;
    power?: number;
    status?: string;
  }[];
  onDfSensorClick?: (id: string) => void;
  highlightedDfSensorId?: string | null;
  focusLocation?: { lat: number; lng: number; zoom?: number } | null;

  /** Persistent geofence polygons loaded from backend (separate from tactical drawings) */
  geofencePolygons?: {
    id: string;
    name: string;
    positions: [number, number][];
    severity: string;
    zone_type: string;
  }[];

  /** Electric fence path lines (start->end, ordered, computed via nearest-fit) */
  fencePaths?: {
    assetId: string;
    positions: [number, number][];
    state: "armed" | "disarmed" | "alarm" | "offline";
  }[];

  /** Highlight/focus support (already used by ElectricFencePage, was missing here) */
  selectedAssetId?: string;
  blinkingAssetId?: string | null;
  children?: React.ReactNode;
  filterProps?: any;
  hideToolbar?: boolean;
  isDfIntelligence?: boolean;
  isFullscreen?: boolean;
  disableSavedView?: boolean;
  externalDrawing?: boolean;
  disableAutoCenter?: boolean;
  /**
   * Embed mode for pages that draw their own data (e.g. cellular interception).
   * Turns off MapView's own data sources: the /ws/rf subscription, DF context,
   * alert popups, and the asset/range/signal/triangulation/alert/colour toolbar
   * buttons. Default false = existing behaviour.
   */
  disableDataLayers?: boolean;
  /**
   * Never read, write or clear the shared saved view / toolbar / colour
   * preferences used by other map pages. Also hides the Save View button.
   */
  isolatedPreferences?: boolean;
  /** Points Reset View fits to. When omitted, the existing asset-based points are used. */
  resetFitPointsOverride?: Array<[number, number]>;
  /** Extra DOM overlays (panels, legends) rendered above the map, outside the Leaflet container. */
  overlay?: React.ReactNode;
  /** Bottom offset (px) for the compass so it can clear the attribution line. Default: existing clamp(). */
  compassBottom?: number;
};

export type JammerControlConfig = {
  moduleId: number;
  jammingCode: number;
  frequency?: number;
  gain: number;
};

type BackendTriangulation = {
  centroid: {
    lat: number;
    lon: number;
  };

  intersections: {
    lat: number;
    lon: number;
  }[];

  rays?: {
    source_id: string;
    source_latitude: number;
    source_longitude: number;
  }[];

  ellipse: {
    major_axis_m: number;
    minor_axis_m: number;
    angle_deg: number;
  };
};


function MapCenterController({
  center,
  onZoomChange,
  shouldFollowCenter,
  focusLocation,
  resetCounter,
}: {
  center: [number, number] | undefined | null;
  onZoomChange: (zoom: number) => void;
  shouldFollowCenter: boolean;
  focusLocation?: { lat: number; lng: number; zoom?: number } | null;
  resetCounter?: number;
}) {
  const map = useMap();
  const lastTargetKeyRef = useRef<string | null>(null);
  const userInteractedRef = useRef<boolean>(false);
  const prevFocusRef = useRef<string | null>(null);

  useMapEvents({
    dragstart: () => {
      userInteractedRef.current = true;
    },
    zoomstart: () => {
      userInteractedRef.current = true;
    },
    zoomend: () => {
      onZoomChange(map.getZoom());
    },
  });

  useEffect(() => {
    const focusKey = focusLocation
      ? `${focusLocation.lat},${focusLocation.lng},${focusLocation.zoom ?? ""}`
      : null;
    if (focusKey && focusKey !== prevFocusRef.current) {
      userInteractedRef.current = true; // User triggered manual fly-to, disable auto-centering
      prevFocusRef.current = focusKey;
    }
  }, [focusLocation]);

  useEffect(() => {
    if (resetCounter !== undefined && resetCounter > 0) {
      userInteractedRef.current = false;
      lastTargetKeyRef.current = null;
    }
  }, [resetCounter]);

  useEffect(() => {
    if (!shouldFollowCenter || !center) return;

    const [lat, lng] = center;

    // 🚨 critical safety check
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      console.warn("Invalid center:", center);
      return;
    }

    const targetKey = `${lat.toFixed(6)},${lng.toFixed(6)}`;

    // 1. Prevent redundant setView calls when center coordinates have not changed
    if (lastTargetKeyRef.current === targetKey) {
      return;
    }

    // 2. Do not override user's cursor-centered zoom or manual pan with auto-recentering
    if (userInteractedRef.current) {
      return;
    }

    lastTargetKeyRef.current = targetKey;
    map.setView([lat, lng], map.getZoom(), { animate: false });
  }, [center, map, shouldFollowCenter]);

  useEffect(() => {
    onZoomChange(map.getZoom());
  }, [map, onZoomChange]);

  return null;
}

function AutoPositionActiveAssets({
  assets,
  disabled = false,
}: {
  assets: any[];
  disabled?: boolean;
}) {
  const map = useMap();
  const hasPositioned = useRef(false);

  useEffect(() => {
    // A user-saved view always has priority over automatic asset positioning.
    if (disabled) return;
    if (hasPositioned.current) return;
    if (!assets || assets.length === 0) return;

    hasPositioned.current = true;

    const activeAssets = assets.filter(
      (a) =>
        (String(a.state).toUpperCase() === "ACTIVE" || String(a.status).toUpperCase() === "ACTIVE") &&
        Number.isFinite(Number(a.latitude)) &&
        Number.isFinite(Number(a.longitude))
    );

    if (activeAssets.length === 0) return;

    if (activeAssets.length === 1) {
      const a = activeAssets[0];
      map.flyTo([Number(a.latitude), Number(a.longitude)], map.getZoom(), { animate: true, duration: 1.5 });
    } else {
      const bounds = L.latLngBounds(activeAssets.map((a) => [Number(a.latitude), Number(a.longitude)]));
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14, animate: true, duration: 1.5 });
    }
  }, [map, assets, disabled]);

  return null;
}

interface MapFlyToAssetProps {
  asset: any | null;
}



function MapFlyToAsset({ asset }: MapFlyToAssetProps) {
  const map = useMap();

  useEffect(() => {
    if (!asset) {
      return;
    }

    const lat = Number(asset.latitude);
    const lng = Number(asset.longitude);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      console.warn("FlyTo skipped: invalid coordinates", {
        asset,
        lat,
        lng,
      });
      return;
    }

    // Make sure Leaflet has the latest container size
    map.invalidateSize();

    // Fly directly to the selected asset
    map.flyTo(
      [lat, lng],
      14,
      {
        animate: true,
        duration: 1.2,
        easeLinearity: 0.25,
      }
    );
  }, [
    asset?.id,
    asset?.latitude,
    asset?.longitude,
    map,
  ]);

  return null;
}


function MapLocationClickHandler({
  setLatitude,
  setLongitude,
  setRadius,
  filterProps,
}: {
  setLatitude?: React.Dispatch<
    React.SetStateAction<string>
  >;

  setLongitude?: React.Dispatch<
    React.SetStateAction<string>
  >;

  setRadius?: React.Dispatch<
    React.SetStateAction<string>
  >;
  filterProps?: any;
}) {
  useMapEvents({
    click(event) {
      const lat = event.latlng.lat;
      const lng = event.latlng.lng;

      // Automatically fill coordinates
      if (setLatitude) setLatitude(lat.toFixed(6));
      if (setLongitude) setLongitude(lng.toFixed(6));

      // Do NOT auto-apply a default radius here. Setting one turned every plain map
      // click into a 5 km location filter that hid all assets far from the click
      // point. The radius filter now only applies once the operator enters a radius
      // in the filter sidebar; `setRadius` is kept in the props for compatibility.

      if (filterProps?.onMapClick) {
        filterProps.onMapClick(lat, lng);
      }
    },
  });

  return null;
}

function MousePositionTracker({
  onPositionChange,
}: {
  onPositionChange: (position: [number, number] | null) => void;
}) {
  useMapEvents({
    mousemove: (event) => {
      onPositionChange([event.latlng.lat, event.latlng.lng]);
    },
    mouseout: () => {
      onPositionChange(null);
    },
  });

  return null;
}

function MapViewportTracker({
  onViewChange,
}: {
  onViewChange: (view: SavedMapView) => void;
}) {
  const map = useMap();

  useMapEvents({
    moveend: () => {
      const center = map.getCenter();
      onViewChange({ center: [center.lat, center.lng], zoom: map.getZoom() });
    },
    zoomend: () => {
      const center = map.getCenter();
      onViewChange({ center: [center.lat, center.lng], zoom: map.getZoom() });
    },
  });

  useEffect(() => {
    const center = map.getCenter();
    onViewChange({ center: [center.lat, center.lng], zoom: map.getZoom() });
  }, [map, onViewChange]);

  return null;
}

function AttributionPrefixController() {
  const map = useMap();

  useEffect(() => {
    map.attributionControl.setPrefix(false);
  }, [map]);

  return null;
}

export function BingTileLayer({
  option,
  url,
  className,
  onTileError,
  onTileLoad,
}: {
  option: BaseMapOption;
  url: string;
  className?: string;
  onTileError: () => void;
  onTileLoad: () => void;
}) {
  const map = useMap();

  useEffect(() => {
    const BingLayerCtor = (L.TileLayer as any).extend({
      getTileUrl(this: any, coords: { x: number; y: number }) {
        const z = this._getZoomForUrl();
        const data = {
          s: this._getSubdomain(coords),
          x: coords.x,
          y: coords.y,
          z,
          quadkey: toQuadKey(coords.x, coords.y, z),
          r: L.Browser.retina ? "@2x" : "",
        };
        return L.Util.template(this._url, data);
      },
    });

    const layer: L.TileLayer = new BingLayerCtor(url, {
      attribution: option.attribution,
      subdomains: option.subdomains,
      maxZoom: option.maxZoom,
      className,
    });

    layer.on("tileerror", onTileError);
    layer.on("tileload", onTileLoad);
    layer.addTo(map);

    return () => {
      layer.off("tileerror", onTileError);
      layer.off("tileload", onTileLoad);
      map.removeLayer(layer);
    };
  }, [
    map,
    option.attribution,
    option.maxZoom,
    option.subdomains,
    url,
    className,
    onTileError,
    onTileLoad,
  ]);

  return null;
}

function DrawMeasureControl({
  polygonColor,
  polylineColor,
  circleColor,
  showNodeLabels,
  onActiveShapeChange,
  onDrawControlReady,
}: {
  polygonColor: string;
  polylineColor: string;
  circleColor: string;
  showNodeLabels: boolean;
  onActiveShapeChange: (shape: DrawShapeType | null) => void;
  onDrawControlReady: (ctrl: any) => void;
}) {
  const map = useMap();

  useEffect(() => {
    const editableLayers = new L.FeatureGroup();
    const shapeNodeLayerGroups = new Map<number, L.LayerGroup>();
    map.addLayer(editableLayers);

    const drawControl = new L.Control.Draw({
      position: "topright",
      draw: {
        polygon: {
          allowIntersection: true,
          showArea: true,
          shapeOptions: {
            color: polygonColor,
            weight: 2,
          },
        },
        polyline: {
          metric: true,
          shapeOptions: {
            color: polylineColor,
            weight: 3,
          },
        },
        rectangle: false,
        circle: {
          shapeOptions: {
            color: circleColor,
            weight: 2,
          },
          showRadius: true,
          metric: true,
        },
        marker: {
          repeatMode: false,
        },
        circlemarker: false,
      },
      edit: {
        featureGroup: editableLayers,
        remove: true,
      },
    });

    map.addControl(drawControl);

    // Hide the native Leaflet draw toolbar — replaced by custom buttons in the parent toolbar
    const nativeContainer = (drawControl as any).getContainer?.() as
      | HTMLElement
      | undefined;
    if (nativeContainer) nativeContainer.style.display = "none";

    // Expose control to parent
    onDrawControlReady(drawControl);

    const onDrawStart: L.LeafletEventHandlerFn = (event) => {
      const layerType = (event as L.DrawEvents.DrawStart).layerType;
      if (
        layerType === "polygon" ||
        layerType === "polyline" ||
        layerType === "circle"
      ) {
        onActiveShapeChange(layerType);
      } else {
        onActiveShapeChange(null);
      }
    };

    const onDrawStop: L.LeafletEventHandlerFn = () => {
      onActiveShapeChange(null);
    };

    const onEditStop: L.LeafletEventHandlerFn = () => {
      onActiveShapeChange(null);
    };

    const onDeleteStop: L.LeafletEventHandlerFn = () => {
      onActiveShapeChange(null);
    };

    map.on(L.Draw.Event.DRAWSTART, onDrawStart);
    map.on(L.Draw.Event.DRAWSTOP, onDrawStop);
    map.on(L.Draw.Event.EDITSTOP, onEditStop);
    map.on(L.Draw.Event.DELETESTOP, onDeleteStop);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter") {
        return;
      }

      const drawToolbar = (drawControl as any)._toolbars?.draw;
      const polygonHandler = drawToolbar?._modes?.polygon?.handler;
      const polylineHandler = drawToolbar?._modes?.polyline?.handler;

      if (
        polygonHandler?.enabled?.() &&
        (polygonHandler._markers?.length ?? 0) >= 4
      ) {
        polygonHandler.completeShape();
        return;
      }

      if (
        polylineHandler?.enabled?.() &&
        (polylineHandler._markers?.length ?? 0) >= 2
      ) {
        polylineHandler.completeShape();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    const renderLineNodeDetails = (lineLayer: L.Polyline) => {
      const ownerId = L.Util.stamp(lineLayer);
      const existing = shapeNodeLayerGroups.get(ownerId);
      if (existing) {
        map.removeLayer(existing);
        shapeNodeLayerGroups.delete(ownerId);
      }

      const latLngs = lineLayer.getLatLngs() as L.LatLng[];
      if (!Array.isArray(latLngs) || latLngs.length === 0) {
        return;
      }

      const layerColor = String(lineLayer.options.color ?? polylineColor);
      const labelsGroup = L.layerGroup();
      let cumulativeMeters = 0;

      for (let index = 0; index < latLngs.length; index += 1) {
        const point = latLngs[index];
        const previousPoint = index > 0 ? latLngs[index - 1] : null;
        const nextPoint =
          index < latLngs.length - 1 ? latLngs[index + 1] : null;

        if (previousPoint) {
          cumulativeMeters += previousPoint.distanceTo(point);
        }

        const segmentMeters = previousPoint
          ? previousPoint.distanceTo(point)
          : 0;
        const angleText = nextPoint
          ? `${getBearingDegrees(point, nextPoint).toFixed(1)} deg`
          : "-";
        const labelText = `P${index + 1}: ${point.lat.toFixed(6)}, ${point.lng.toFixed(6)} | ${(segmentMeters / 1000).toFixed(3)} km | ${angleText}`;

        const nodeLayer = L.circleMarker(point, {
          radius: 4,
          color: layerColor,
          weight: 2,
          fillColor: "#ffffff",
          fillOpacity: 1,
          interactive: false,
        });

        nodeLayer.bindTooltip(labelText, {
          permanent: true,
          direction: "top",
          offset: [0, -10],
          opacity: 0.95,
        });

        labelsGroup.addLayer(nodeLayer);
      }

      if (showNodeLabels) {
        labelsGroup.addTo(map);
      }
      shapeNodeLayerGroups.set(ownerId, labelsGroup);
    };

    const renderPolygonNodeDetails = (polygonLayer: L.Polygon) => {
      const ownerId = L.Util.stamp(polygonLayer);
      const existing = shapeNodeLayerGroups.get(ownerId);
      if (existing) {
        map.removeLayer(existing);
        shapeNodeLayerGroups.delete(ownerId);
      }

      const latLngs = (polygonLayer.getLatLngs()[0] ?? []) as L.LatLng[];
      if (!Array.isArray(latLngs) || latLngs.length < 3) {
        return;
      }

      const layerColor = String(polygonLayer.options.color ?? polygonColor);
      const labelsGroup = L.layerGroup();

      for (let index = 0; index < latLngs.length; index += 1) {
        const point = latLngs[index];
        const previousPoint =
          index > 0 ? latLngs[index - 1] : latLngs[latLngs.length - 1];
        const nextPoint =
          index < latLngs.length - 1 ? latLngs[index + 1] : latLngs[0];

        const segmentMeters = previousPoint.distanceTo(point);
        const angleText = `${getBearingDegrees(point, nextPoint).toFixed(1)} deg`;
        const labelText = `P${index + 1}: ${point.lat.toFixed(6)}, ${point.lng.toFixed(6)} | ${(segmentMeters / 1000).toFixed(3)} km | ${angleText}`;

        const nodeLayer = L.circleMarker(point, {
          radius: 4,
          color: layerColor,
          weight: 2,
          fillColor: "#ffffff",
          fillOpacity: 1,
          interactive: false,
        });

        nodeLayer.bindTooltip(labelText, {
          permanent: true,
          direction: "top",
          offset: [0, -10],
          opacity: 0.95,
        });

        labelsGroup.addLayer(nodeLayer);
      }

      if (showNodeLabels) {
        labelsGroup.addTo(map);
      }
      shapeNodeLayerGroups.set(ownerId, labelsGroup);
    };

    const bindPolylinePopup = (polylineLayer: L.Polyline) => {
      const latLngs = polylineLayer.getLatLngs() as L.LatLng[];
      const distanceMeters = latLngs.slice(1).reduce((total, point, index) => {
        return total + point.distanceTo(latLngs[index]);
      }, 0);
      const distanceKm = (distanceMeters / 1000).toFixed(3);
      polylineLayer.bindPopup(`Distance: ${distanceKm} km`);
    };

    const bindPolygonPopup = (polygonLayer: L.Polygon) => {
      const polygonLatLngs = polygonLayer.getLatLngs()[0] as L.LatLng[];
      const areaSqM = L.GeometryUtil.geodesicArea(polygonLatLngs);
      const areaSqKm = (areaSqM / 1_000_000).toFixed(3);
      polygonLayer.bindPopup(`Area: ${areaSqKm} km^2`);
    };

    const bindCirclePopup = (circleLayer: L.Circle) => {
      const radiusM = circleLayer.getRadius();
      const radiusKm = (radiusM / 1000).toFixed(3);
      const areaSqKm = ((Math.PI * radiusM * radiusM) / 1_000_000).toFixed(3);
      circleLayer.bindPopup(`Radius: ${radiusKm} km | Area: ${areaSqKm} km^2`);
    };

    const bindMarkerPopup = (
      markerLayer: L.Marker,
      bookmarkText: string,
      createdAt: string,
    ) => {
      const markerWithMeta = markerLayer as L.Marker & {
        __bookmarkText?: string;
        __bookmarkCreatedAt?: string;
      };
      markerWithMeta.__bookmarkText = bookmarkText;
      markerWithMeta.__bookmarkCreatedAt = createdAt;

      const latLng = markerLayer.getLatLng();
      markerLayer.bindTooltip(bookmarkText, {
        permanent: true,
        direction: "top",
        offset: [0, -10],
        opacity: 0.95,
      });
      markerLayer.bindPopup(
        `<strong>${bookmarkText}</strong><br/>Lat: ${latLng.lat.toFixed(6)}<br/>Lon: ${latLng.lng.toFixed(6)}<br/>Time: ${createdAt}`,
      );
    };

    const syncShapePresentation = (shapeLayer: L.Layer) => {
      if (
        shapeLayer instanceof L.Polyline &&
        !(shapeLayer instanceof L.Polygon)
      ) {
        renderLineNodeDetails(shapeLayer as L.Polyline);
        bindPolylinePopup(shapeLayer as L.Polyline);
        return;
      }

      if (shapeLayer instanceof L.Polygon) {
        renderPolygonNodeDetails(shapeLayer as L.Polygon);
        bindPolygonPopup(shapeLayer as L.Polygon);
        return;
      }

      if (shapeLayer instanceof L.Circle) {
        bindCirclePopup(shapeLayer as L.Circle);
      }
    };

    const saveDrawingsToStorage = () => {
      const persistedShapes: PersistedDrawShape[] = [];

      editableLayers.eachLayer((currentLayer: L.Layer) => {
        if (
          currentLayer instanceof L.Polyline &&
          !(currentLayer instanceof L.Polygon)
        ) {
          const latLngs = currentLayer.getLatLngs() as L.LatLng[];
          persistedShapes.push({
            type: "polyline",
            color: String(currentLayer.options.color ?? polylineColor),
            points: latLngs.map((point) => [point.lat, point.lng]),
          });
          return;
        }

        if (currentLayer instanceof L.Polygon) {
          const latLngs = (currentLayer.getLatLngs()[0] ?? []) as L.LatLng[];
          persistedShapes.push({
            type: "polygon",
            color: String(currentLayer.options.color ?? polygonColor),
            points: latLngs.map((point) => [point.lat, point.lng]),
          });
          return;
        }

        if (currentLayer instanceof L.Circle) {
          const center = currentLayer.getLatLng();
          persistedShapes.push({
            type: "circle",
            color: String(currentLayer.options.color ?? circleColor),
            center: [center.lat, center.lng],
            radiusM: currentLayer.getRadius(),
          });
          return;
        }

        if (currentLayer instanceof L.Marker) {
          const markerLayer = currentLayer as L.Marker & {
            __bookmarkText?: string;
            __bookmarkCreatedAt?: string;
          };
          const latLng = markerLayer.getLatLng();
          const bookmarkText =
            markerLayer.__bookmarkText ??
            String(markerLayer.getTooltip()?.getContent() ?? "Bookmark Pin");
          const createdAt =
            markerLayer.__bookmarkCreatedAt ?? new Date().toLocaleString();
          persistedShapes.push({
            type: "marker",
            center: [latLng.lat, latLng.lng],
            bookmarkText,
            createdAt,
          });
        }
      });

      localStorage.setItem(
        DRAW_SHAPES_STORAGE_KEY,
        JSON.stringify(persistedShapes),
      );
    };

    const restoreDrawingsFromStorage = () => {
      let persistedShapes: PersistedDrawShape[] = [];
      try {
        const raw = localStorage.getItem(DRAW_SHAPES_STORAGE_KEY);
        if (!raw) {
          return;
        }
        const parsed = JSON.parse(raw) as PersistedDrawShape[];
        if (Array.isArray(parsed)) {
          persistedShapes = parsed;
        }
      } catch {
        return;
      }

      for (const shape of persistedShapes) {
        if (
          shape.type === "polyline" &&
          Array.isArray(shape.points) &&
          shape.points.length >= 2
        ) {
          const polylineLayer = L.polyline(
            shape.points.map(([lat, lng]) => [lat, lng] as [number, number]),
            { color: shape.color ?? polylineColor, weight: 3 },
          );
          editableLayers.addLayer(polylineLayer);
          syncShapePresentation(polylineLayer);
          continue;
        }

        if (
          shape.type === "polygon" &&
          Array.isArray(shape.points) &&
          shape.points.length >= 3
        ) {
          const polygonLayer = L.polygon(
            shape.points.map(([lat, lng]) => [lat, lng] as [number, number]),
            { color: shape.color ?? polygonColor, weight: 2 },
          );
          editableLayers.addLayer(polygonLayer);
          syncShapePresentation(polygonLayer);
          continue;
        }

        if (
          shape.type === "circle" &&
          shape.center &&
          typeof shape.radiusM === "number"
        ) {
          const circleLayer = L.circle(shape.center, {
            radius: shape.radiusM,
            color: shape.color ?? circleColor,
            weight: 2,
          });
          editableLayers.addLayer(circleLayer);
          syncShapePresentation(circleLayer);
          continue;
        }

        if (shape.type === "marker" && shape.center) {
          const markerLayer = L.marker(shape.center);
          const bookmarkText =
            (shape.bookmarkText ?? "Bookmark Pin").trim() || "Bookmark Pin";
          const createdAt = shape.createdAt ?? new Date().toLocaleString();
          bindMarkerPopup(markerLayer, bookmarkText, createdAt);
          editableLayers.addLayer(markerLayer);
        }
      }
    };

    const onCreated: L.LeafletEventHandlerFn = (event) => {
      const drawEvent = event as L.DrawEvents.Created;
      const layer = drawEvent.layer;

      if (drawEvent.layerType === "polygon") {
        (layer as L.Polygon).setStyle({ color: polygonColor });
      }
      if (drawEvent.layerType === "polyline") {
        (layer as L.Polyline).setStyle({ color: polylineColor });
      }
      if (drawEvent.layerType === "circle") {
        (layer as L.Circle).setStyle({ color: circleColor });
      }

      editableLayers.addLayer(layer);

      if (drawEvent.layerType === "polyline") {
        const polylineLayer = layer as L.Polyline;
        syncShapePresentation(polylineLayer);
        polylineLayer.openPopup();
      }

      if (drawEvent.layerType === "polygon") {
        const polygonLayer = layer as L.Polygon;
        syncShapePresentation(polygonLayer);
        polygonLayer.openPopup();
      }

      if (drawEvent.layerType === "circle") {
        const circleLayer = layer as L.Circle;
        syncShapePresentation(circleLayer);
        circleLayer.openPopup();
      }

      if (drawEvent.layerType === "marker") {
        const marker = layer as L.Marker;
        const createdAt = new Date().toLocaleString();
        const bookmarkTextInput =
          window.prompt("Enter bookmark text", "Bookmark Pin") ??
          "Bookmark Pin";
        const bookmarkText = bookmarkTextInput.trim() || "Bookmark Pin";
        bindMarkerPopup(marker, bookmarkText, createdAt);
        marker.openPopup();
      }

      saveDrawingsToStorage();
    };

    const onEdited: L.LeafletEventHandlerFn = (event) => {
      const editedLayers = (event as L.DrawEvents.Edited).layers;
      editedLayers.eachLayer((editedLayer: L.Layer) => {
        syncShapePresentation(editedLayer);
      });
      saveDrawingsToStorage();
    };

    const onDeleted: L.LeafletEventHandlerFn = (event) => {
      const deletedLayers = (event as L.DrawEvents.Deleted).layers;
      deletedLayers.eachLayer((deletedLayer: L.Layer) => {
        const ownerId = L.Util.stamp(deletedLayer);
        const labelsGroup = shapeNodeLayerGroups.get(ownerId);
        if (!labelsGroup) {
          return;
        }
        map.removeLayer(labelsGroup);
        shapeNodeLayerGroups.delete(ownerId);
      });
      saveDrawingsToStorage();
    };

    restoreDrawingsFromStorage();

    map.on(L.Draw.Event.CREATED, onCreated);
    map.on(L.Draw.Event.EDITED, onEdited);
    map.on(L.Draw.Event.DELETED, onDeleted);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      map.off(L.Draw.Event.DRAWSTART, onDrawStart);
      map.off(L.Draw.Event.DRAWSTOP, onDrawStop);
      map.off(L.Draw.Event.EDITSTOP, onEditStop);
      map.off(L.Draw.Event.DELETESTOP, onDeleteStop);
      map.off(L.Draw.Event.CREATED, onCreated);
      map.off(L.Draw.Event.EDITED, onEdited);
      map.off(L.Draw.Event.DELETED, onDeleted);
      onDrawControlReady(null);
      saveDrawingsToStorage();
      shapeNodeLayerGroups.forEach((labelsGroup) => {
        map.removeLayer(labelsGroup);
      });
      shapeNodeLayerGroups.clear();
      map.removeControl(drawControl);
      map.removeLayer(editableLayers);
    };
  }, [
    map,
    polygonColor,
    polylineColor,
    circleColor,
    showNodeLabels,
    onActiveShapeChange,
  ]);

  return null;
}

function MapResetController({
  center,
  fitPoints,
  savedView,
  resetCounter,
}: {
  center: [number, number];
  fitPoints: Array<[number, number]>;
  savedView: SavedMapView | null;
  resetCounter: number;
}) {
  const map = useMap();
  const lastHandledResetRef = useRef(0);

  useEffect(() => {
    if (resetCounter <= 0 || resetCounter === lastHandledResetRef.current) {
      return;
    }
    lastHandledResetRef.current = resetCounter;

    map.invalidateSize();
    requestAnimationFrame(() => {
      if (savedView) {
        map.setView(savedView.center, savedView.zoom, { animate: false });
      } else if (fitPoints.length > 0) {
        const bounds = L.latLngBounds(fitPoints);
        map.fitBounds(bounds, {
          padding: [30, 30],
          maxZoom: 16,
          animate: false,
        });
      } else {
        map.setView(center, 13, { animate: false });
      }
      map.invalidateSize();
    });
  }, [center, fitPoints, map, resetCounter, savedView]);

  return null;
}

function MapResizeController() {
  const map = useMap();

  useEffect(() => {
    let rafId = 0;

    const scheduleInvalidate = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      rafId = requestAnimationFrame(() => {
        map.invalidateSize();
      });
    };

    scheduleInvalidate();
    const earlyTimer = window.setTimeout(scheduleInvalidate, 150);
    const settleTimer = window.setTimeout(scheduleInvalidate, 800);

    window.addEventListener("resize", scheduleInvalidate);
    // Invalidate after browser fullscreen transitions so tiles fill correctly
    document.addEventListener("fullscreenchange", scheduleInvalidate);
    document.addEventListener("webkitfullscreenchange", scheduleInvalidate);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        scheduleInvalidate();
      });
      resizeObserver.observe(map.getContainer());
    }

    return () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      window.clearTimeout(earlyTimer);
      window.clearTimeout(settleTimer);
      window.removeEventListener("resize", scheduleInvalidate);
      document.removeEventListener("fullscreenchange", scheduleInvalidate);
      document.removeEventListener("webkitfullscreenchange", scheduleInvalidate);
      resizeObserver?.disconnect();
    };
  }, [map]);

  return null;
}

function MapRefCapture({
  mapRef,
}: {
  mapRef: React.MutableRefObject<L.Map | null>;
}) {
  const map = useMap();
  useEffect(() => {
    mapRef.current = map;
    return () => {
      mapRef.current = null;
    };
  }, [map, mapRef]);
  return null;
}

let _animInjected = false;
function injectAnim() {
  if (_animInjected || typeof document === "undefined") return;
  _animInjected = true;
  const s = document.createElement("style");
  s.textContent = `@keyframes dfDash { to { stroke-dashoffset: -20; } } .df-line { animation: dfDash 1.2s linear infinite; }`;
  document.head.appendChild(s);
}



// function DFLines({
//   stations,
//   systemIds,
//   triangulation,
//    showOverlay,
// }: {
//   stations: Station[];
//   systemIds: string[];
//   triangulation: BackendTriangulation | null;
//   showOverlay: boolean;
// }) {
//   const map = useMap();
//   const groupRef = useRef<L.LayerGroup | null>(null);

//  useEffect(() => {
//   injectAnim();

//   // if (groupRef.current) {
//   //   // map.removeLayer(groupRef.current);

//   //   groupRef.current.clearLayers();
//   // map.removeLayer(groupRef.current);
//   // groupRef.current = null;
//   // }
//   //  if (groupRef.current) {
//   //   map.removeLayer(groupRef.current);
//   // }

//   // const group = L.layerGroup().addTo(map);
//   // groupRef.current = group;

//   if (!groupRef.current) {
//   groupRef.current = L.layerGroup().addTo(map);
// }

// const group = groupRef.current;

// // clear existing drawings
// group.clearLayers();

//   // ONLY DRAW WHEN ENABLED
//   if (showOverlay) {

//     // -----------------------------------
//     // Bearing Lines
//     // -----------------------------------

//     stations.forEach((st) => {
//       if (isNaN(st.bearing)) return;

//       const color = systemColor(st.system_id, systemIds);

//       const coords = getBearingLine(
//         st.lat,
//         st.lon,
//         st.bearing,
//         150,
//       );

//       const line = L.polyline(coords, {
//         color,
//         weight: 2.5,
//         opacity: 0.9,
//         dashArray: "8 5",
//       });

//       line.on("add", () => {
//         const el = (line as any)._path as SVGPathElement;

//         if (el) {
//           el.classList.add("df-line");
//         }
//       });

//       line.addTo(group);
//     });

//     // -----------------------------------
//     // Triangulation
//     // -----------------------------------

//     if (triangulation) {

//       triangulation.intersections.forEach((pt) => {

//         L.circleMarker([pt.lat, pt.lon], {
//           radius: 6,
//           color: "#facc15",
//           fillColor: "#facc15",
//           fillOpacity: 0.9,
//           weight: 2,
//         })
//           .bindTooltip("RF Intersection")
//           .addTo(group);
//       });

//       const ellipse = triangulation.ellipse;

//       // @ts-ignore
//       const rfEllipse = L.ellipse(
//         [
//           triangulation.centroid.lat,
//           triangulation.centroid.lon,
//         ],
//         [
//           ellipse.major_axis_m/6,
//           ellipse.minor_axis_m/6,
//         ],
//         ellipse.angle_deg,
//         {
//           color: "#60a5fa",
//           weight: 0,  //dashed line
//           fillColor: "#60a5fa",
//           fillOpacity: 0.15,
//           dashArray: "12 8",
//         },
//       );

//       rfEllipse.addTo(group);

//       if (triangulation.intersections.length >= 3) {

//         L.polygon(
//           triangulation.intersections.map((p) => [
//             p.lat,
//             p.lon,
//           ]),
//           {
//             color: "#ef4444",
//             weight: 1.5,
//             fillColor: "#ef4444",
//             fillOpacity: 0.07,
//           },
//         ).addTo(group);
//       }
//     }
//   }

//   return () => {
//     //  group.clearLayers();
//     // map.removeLayer(group);
//   };

// }, [
//   stations,
//   systemIds,
//   triangulation,
//   showOverlay,
//   map,
// ]);

// return null;
// }

function DFLines({
  stations,
  systemIds,
  triangulation,
  showOverlay,
}: {
  stations: Station[];
  systemIds: string[];
  triangulation: BackendTriangulation | null;
  showOverlay: boolean;
}) {
  const map = useMap();
  const groupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    injectAnim();

    if (groupRef.current) {
      map.removeLayer(groupRef.current);
    }

    const group = L.layerGroup().addTo(map);
    groupRef.current = group;

    // ONLY DRAW WHEN ENABLED
    if (showOverlay) {

      // -----------------------------------
      // Bearing Lines
      // -----------------------------------

      stations.forEach((st) => {
        if (isNaN(st.bearing)) return;

        const color = systemColor(st.system_id, systemIds);

        const coords = getBearingLine(
          st.lat,
          st.lon,
          st.bearing,
          150,
        );

        const line = L.polyline(coords, {
          color,
          weight: 2.5,
          opacity: 0.9,
          dashArray: "8 5",
        });

        line.on("add", () => {
          const el = (line as any)._path as SVGPathElement;

          if (el) {
            el.classList.add("df-line");
          }
        });

        line.addTo(group);
      });

      // -----------------------------------
      // Triangulation
      // -----------------------------------

      const { intersections: exactIntersections, triangle: exactTriangle } =
        computeBearingLineIntersections(stations, 150);

      exactIntersections.forEach((pt) => {
        L.circleMarker([pt.lat, pt.lng], {
          radius: 6,
          color: "#facc15",
          fillColor: "#facc15",
          fillOpacity: 0.9,
          weight: 2,
        })
          .bindTooltip("RF Intersection")
          .addTo(group);
      });

      if (triangulation?.ellipse) {
        const ellipse = triangulation.ellipse;

        // @ts-ignore
        const rfEllipse = L.ellipse(
          [
            triangulation.centroid.lat,
            triangulation.centroid.lon,
          ],
          [
            ellipse.major_axis_m,
            ellipse.minor_axis_m,
          ],
          ellipse.angle_deg,
          {
            color: "#60a5fa",
            weight: 1,
            fillColor: "#60a5fa",
            fillOpacity: 0.15,
            dashArray: "12 8",
          },
        );

        rfEllipse.addTo(group);
      }

      if (exactTriangle.length >= 3) {
        L.polygon(
          exactTriangle.map((p) => [
            p.lat,
            p.lng,
          ]),
          {
            color: "#ef4444",
            weight: 1.5,
            fillColor: "#ef4444",
            fillOpacity: 0.07,
          },
        ).addTo(group);
      }
    }

    return () => {
      map.removeLayer(group);
    };

  }, [
    stations,
    systemIds,
    triangulation,
    showOverlay,
    map,
  ]);

  return null;
}

function toLatLngTuple(value: number[] | undefined): [number, number] | undefined {
  if (
    Array.isArray(value) &&
    value.length === 2 &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1])
  ) {
    return [value[0], value[1]];
  }
  return undefined;
}

function safePoint(lat: any, lng: any): [number, number] | null {
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    return [lat, lng];
  }
  return null;
}

function isValidLatLng(lat: any, lng: any): lat is number {
  return Number.isFinite(lat) && Number.isFinite(lng);
}

type DFSystemRecord = {
  lat: number;
  lon: number;
  doa: number;
  lastUpdate?: number;
};

// function customAssetIcon(source: string, color: string) {
//   const marker = document.createElement('div');
//   Object.assign(marker.style, {width:'36px', height:'36px', borderRadius:'50%', background:'var(--panel-bg)', border:`3px solid ${color}`, display:'grid', placeItems:'center'});
//   const image = document.createElement('img');
//   image.src = source; image.alt = ''; image.width = 26; image.height = 26;
//   image.style.objectFit = 'contain'; marker.appendChild(image);
//   return L.divIcon({html:marker,className:'asset-custom-icon',iconSize:[36,36],iconAnchor:[18,18],popupAnchor:[0,-18]});
// }

export default function MapView({
  assets = [],
  alerts = [],
  signals = [],
  tcpRecentMessages = [],
  heatCells = [],
  coveragePoints = [],
  triangulation = null,
  dfBearingLines = [],
  dfSensorMarkers = [],
  geofencePolygons = [],
  radarTracks = [],
  fencePaths = [],
  assetConnectionMode = "none",
  mapHeight = "500px",
  showOnlyDirectionFinders = false,
  jammerLifecycleByAssetId = {},
  jammerActionInProgressId = null,
  onJammerToggle,
  initialShowAlerts = true,
  initialShowSignals = true,
  focusLocation = null,
  onDfSensorClick,
  highlightedDfSensorId = null,
  children,
  hideToolbar = false,
  filterProps,
  isDfIntelligence = false,
  selectedAssetId,
  blinkingAssetId = null,
  isFullscreen = false,
  disableSavedView = false,
  externalDrawing = false,
  disableAutoCenter = false,
  disableDataLayers = false,
  isolatedPreferences = false,
  resetFitPointsOverride,
  overlay,
  compassBottom,
}: Props) {

  const [selectedAsset, setSelectedAsset] = useState<any | null>(null);
  const dfContext = useDFContext();
  // With disableDataLayers the DF feed is ignored so no stations/triangulation are drawn.
  const systemIds = disableDataLayers ? EMPTY_SYSTEM_IDS : dfContext.systemIds;
  const selectedSystems = disableDataLayers ? EMPTY_SYSTEM_IDS : dfContext.selectedSystems;
  const globalLatestBySystem = disableDataLayers ? EMPTY_LATEST_BY_SYSTEM : dfContext.latestBySystem;
  const filteredLatestBySystem = disableDataLayers ? EMPTY_LATEST_BY_SYSTEM : dfContext.filteredLatestBySystem;
  const latestBySystem = isDfIntelligence ? filteredLatestBySystem : globalLatestBySystem;
  const [isDark, setIsDark] = useState(false);
  const { mode } = useTheme();
  const defaultCenter = DELHI_CENTER;
  const [blinkOn, setBlinkOn] = useState(true);
  const [highlightedAssetId, setHighlightedAssetId] = useState<string | null>(null);

  useEffect(() => {
    if (selectedAssetId) {
      setHighlightedAssetId(selectedAssetId);
      const timer = setTimeout(() => {
        setHighlightedAssetId((current) => (current === selectedAssetId ? null : current));
      }, 8000);
      return () => clearTimeout(timer);
    }
  }, [selectedAssetId]);
  const [openPopupAlertIds, setOpenPopupAlertIds] = useState<Set<string>>(new Set());

  const [alertPopupScreenPos, setAlertPopupScreenPos] = useState<{ x: number, y: number } | null>(null);

  const [topAlertId, setTopAlertId] = useState<string | null>(null);

  const [activeLocationKey, setActiveLocationKey] = useState<string | null>(null);

  const popupRefs = useRef<Map<string, L.Popup>>(new Map());

  const [mapZoom, setMapZoom] = useState(13);
  const [mousePosition, setMousePosition] = useState<[number, number] | null>(
    null,
  );
  const [hiddenIntersectionCardIds, setHiddenIntersectionCardIds] = useState<Set<string>>(new Set());
  const [showDfInfoPanel, setShowDfInfoPanel] = useState(false);

  // DF Information Panel Pin state with localStorage persistence
  const [isDfInfoPinned, setIsDfInfoPinned] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(MAP_DF_INFO_PINNED_KEY);
      return stored === null ? true : stored === "true";
    } catch {
      return true;
    }
  });
  const [isDfInfoHovered, setIsDfInfoHovered] = useState<boolean>(false);
  const [isDfInfoExpanded, setIsDfInfoExpanded] = useState<boolean>(true);

  const handleToggleDfInfoPin = useCallback(() => {
    setIsDfInfoPinned((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MAP_DF_INFO_PINNED_KEY, String(next));
      } catch { }
      if (next) {
        setIsDfInfoExpanded(true);
      }
      return next;
    });
  }, []);

  // Tactical Toolbar visibility state (+ / - button on top-right of map)
  const [showMapToolbar, setShowMapToolbar] = useState<boolean>(() => {
    if (isolatedPreferences) return true;
    try {
      const stored = localStorage.getItem("ui.operator.map.showToolbar");
      return stored === null ? true : stored === "true";
    } catch {
      return true;
    }
  });

  // Draggable Toolbar Position state with localStorage persistence
  const [toolbarPos, setToolbarPos] = useState<{ x: number; y: number }>(() => {
    if (isolatedPreferences) return { x: 16, y: 16 };
    try {
      const stored = localStorage.getItem("ui.operator.map.toolbarPos");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (typeof parsed?.x === "number" && typeof parsed?.y === "number") {
          return parsed;
        }
      }
    } catch { }
    return { x: 16, y: 16 };
  });

  const [isDraggingToolbar, setIsDraggingToolbar] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; initX: number; initY: number } | null>(null);

  const handleToolbarDragStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingToolbar(true);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initX: toolbarPos.x,
      initY: toolbarPos.y,
    };
  }, [toolbarPos]);

  useEffect(() => {
    if (!isDraggingToolbar) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      const newX = Math.max(8, Math.min(window.innerWidth - 80, dragRef.current.initX + dx));
      const newY = Math.max(8, Math.min(window.innerHeight - 60, dragRef.current.initY + dy));
      setToolbarPos({ x: newX, y: newY });
    };

    const handleMouseUp = () => {
      setIsDraggingToolbar(false);
      dragRef.current = null;
      setToolbarPos((current) => {
        if (isolatedPreferences) return current;
        try {
          localStorage.setItem("ui.operator.map.toolbarPos", JSON.stringify(current));
        } catch { }
        return current;
      });
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDraggingToolbar]);

  const activeDirectionFinderAssetsRef = useRef<AssetRecord[] | null>(null);

  const doaIconCacheRef = useRef<Map<string, {
    doa: number | null;
    doaColor: string;
    doaLabelText: string;
    labelIcon?: L.DivIcon;
    arrowIcon?: L.DivIcon;
  }>>(new Map());



  const handleAssetClick = useCallback((asset: any) => {
    if (!asset) {
      return;
    }

    const latitude = Number(asset.latitude);
    const longitude = Number(asset.longitude);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      setSelectedAsset(asset);
      return;
    }

    setSelectedAsset({
      ...asset,
      latitude,
      longitude,
    });
  }, []);



  const activeIds =
    (selectedSystems?.length ?? 0) > 0 ? selectedSystems : systemIds;

  const now = Date.now();
  const stations: Station[] = activeIds
    .map((sid) => {


      const r = latestBySystem[sid];
      if (!r) return null;

      const ts = new Date(
        r.timestamp ?? 0
      ).getTime();

      if (
        !ts ||
        now - ts > 10000
      ) {
        return null;
      }

      const lat = Number(r.lat);
      const lon = Number(r.lon);

      if (isNaN(lat) || isNaN(lon)) return null;

      return {
        system_id: sid,
        lat,
        lon,
        bearing: r.doa,
      };
    })
    .filter(Boolean) as Station[];


  // 👇 ADD THIS HERE
  function getColorFromId(id: string) {
    const colors = [
      "#22c55e",
      "#3b82f6",
      "#f59e0b",
      "#ef4444",
      "#a855f7",
      "#06b6d4",
      "#84cc16",
    ];

    let hash = 0;
    for (let i = 0; i < id.length; i++) {
      hash = id.charCodeAt(i) + ((hash << 5) - hash);
    }

    return colors[Math.abs(hash) % colors.length];
  }
  const [resetCounter, setResetCounter] = useState(0);
  const [showAssets, setShowAssets] = useState(() => {
    try {
      const raw = localStorage.getItem(MAP_SAVED_VIEW_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.showAssets === "boolean") return parsed.showAssets;
      }
    } catch { /* ignore */ }
    return true;
  });
  const [showAlerts, setShowAlerts] = useState(initialShowAlerts);

  type TimeRange = "15s" | "30s" | "60s" | "All";
  const [timeRange, setTimeRange] = useState<TimeRange>("All");
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [isAlertDropdownOpen, setIsAlertDropdownOpen] = useState(false);

  useEffect(() => {
    if (timeRange === "All") return;
    const interval = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [timeRange]);
  const [showSignals, setShowSignals] = useState(initialShowSignals);
  const [showRangeOverlays, setShowRangeOverlays] = useState(() => {
    try {
      const raw = localStorage.getItem(MAP_SAVED_VIEW_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.showRangeOverlays === "boolean") return parsed.showRangeOverlays;
      }
    } catch { /* ignore */ }
    return true;
  });

  const [radarTrailDurationMs, setRadarTrailDurationMs] = useState<number>(() => {
    const raw = localStorage.getItem("ui.operator.map.radarTrailDuration");
    const parsed = raw ? Number(raw) : 30000;
    return Number.isFinite(parsed) ? parsed : 30000;
  });

  useEffect(() => {
    if (isolatedPreferences) return;
    localStorage.setItem("ui.operator.map.radarTrailDuration", String(radarTrailDurationMs));
  }, [radarTrailDurationMs]);

  const [showHeatOverlay, setShowHeatOverlay] = useState(true);
  const [showTriangulationOverlay, setShowTriangulationOverlay] =
    useState(() => {
      try {
        const raw = localStorage.getItem(MAP_SAVED_VIEW_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (typeof parsed.showTriangulationOverlay === "boolean") return parsed.showTriangulationOverlay;
        }
      } catch { /* ignore */ }
      return false;
    });
  // Lat/lon/distance cards shown beside LOB intersection points.
  const [showLobCards, setShowLobCards] = useState<boolean>(() => {
    try {
      return localStorage.getItem("c2.map.showLobCards") !== "false";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("c2.map.showLobCards", String(showLobCards));
    } catch { /* ignore */ }
  }, [showLobCards]);
  const [showNodeLabels, setShowNodeLabels] = useState<boolean>(() => {
    const raw = localStorage.getItem(MAP_NODE_LABELS_VISIBLE_KEY);
    if (raw === "true") return true;
    if (raw === "false") return false;
    return true;
  });
  const [polygonColor, setPolygonColor] = useState("#0ea5e9");
  const [polylineColor, setPolylineColor] = useState("#16a34a");
  const [circleColor, setCircleColor] = useState("#f59e0b");
  const [activeDrawShape, setActiveDrawShape] = useState<DrawShapeType | null>(
    null,
  );
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const drawControlRef = useRef<any>(null);
  // Ref to the outer wrapper div — used for native browser Fullscreen API
  const containerRef = useRef<HTMLDivElement | null>(null);
  // Internal fullscreen state: true when THIS map is in fullscreen mode
  const [isFs, setIsFs] = useState(false);

  // Keep isFs in sync with the browser's native fullscreen element
  useEffect(() => {
    const handleFsChange = () => {
      const fsEl = document.fullscreenElement ||
        (document as any).webkitFullscreenElement;
      setIsFs(fsEl === containerRef.current);
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    document.addEventListener("webkitfullscreenchange", handleFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFsChange);
      document.removeEventListener("webkitfullscreenchange", handleFsChange);
    };
  }, []);

  // Toggle fullscreen: prefer the browser native API, fall back to CSS-only
  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    const fsEl = document.fullscreenElement ||
      (document as any).webkitFullscreenElement;
    try {
      if (!fsEl) {
        // Enter fullscreen
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if ((el as any).webkitRequestFullscreen) {
          await (el as any).webkitRequestFullscreen();
        } else {
          // Browser doesn’t support native API — use CSS overlay
          setIsFs(true);
        }
      } else {
        // Exit fullscreen
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if ((document as any).webkitExitFullscreen) {
          await (document as any).webkitExitFullscreen();
        } else {
          setIsFs(false);
        }
      }
    } catch {
      // requestFullscreen may throw if user gesture is lost; do CSS fallback
      setIsFs((prev) => !prev);
    }
  }, []);

  // Also ESC key exits the CSS-only overlay fallback
  useEffect(() => {
    if (!isFs) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" &&
        !(document.fullscreenElement || (document as any).webkitFullscreenElement)) {
        setIsFs(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFs]);

  const handleActiveShapeChange = useCallback((shape: DrawShapeType | null) => {
    setActiveDrawShape(shape);
    if (!shape) setActiveTool(null);
  }, []);

  const handleDrawControlReady = useCallback((ctrl: any) => {
    drawControlRef.current = ctrl;
  }, []);

  const handleDrawTool = useCallback(
    (tool: string) => {
      const ctrl = drawControlRef.current;
      if (!ctrl) return;
      const drawModes = ctrl._toolbars?.draw?._modes;
      const editModes = ctrl._toolbars?.edit?._modes;

      // Disable current tool
      if (activeTool) {
        if (activeTool === "edit") editModes?.edit?.handler?.disable?.();
        else if (activeTool === "delete")
          editModes?.remove?.handler?.disable?.();
        else drawModes?.[activeTool]?.handler?.disable?.();
      }

      if (activeTool === tool) {
        setActiveTool(null);
        return;
      }

      // Enable new tool
      if (tool === "edit") editModes?.edit?.handler?.enable?.();
      else if (tool === "delete") editModes?.remove?.handler?.enable?.();
      else drawModes?.[tool]?.handler?.enable?.();
      setActiveTool(tool);
    },
    [activeTool],
  );
  const [baseMapId, setBaseMapId] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(MAP_SAVED_VIEW_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (BASE_MAP_OPTIONS.some(option => option.id === parsed.baseMapId)) return parsed.baseMapId;
      }
    } catch { /* ignore */ }
    return "osm";
  });
  const [offlineMapConfig, setOfflineMapConfig] = useState<OfflineMapConfig>();
  useEffect(() => {
    let cancelled = false;
    getOfflineMaps().then(response => { if (!cancelled) setOfflineMapConfig(response.data); }).catch(() => { });
    return () => { cancelled = true; };
  }, []);
  const availableBaseMaps = BASE_MAP_OPTIONS.filter(option => option.id !== 'offline-local' || offlineMapConfig?.enabled)
    .filter(option => option.id !== 'arcgis-imagery' || (offlineMapConfig?.arcgis_enabled && offlineMapConfig.arcgis_api_key))
    .map(option => option.id === 'arcgis-imagery' ? { ...option, url: `${option.url}?token=${encodeURIComponent(offlineMapConfig?.arcgis_api_key ?? '')}` } : option)
    .map(option => option.id === 'offline-local' && offlineMapConfig ? {
      ...option, url: offlineMapConfig.url, attribution: offlineMapConfig.attribution, maxZoom: offlineMapConfig.max_zoom,
    } : option);
  const [showBaseMapSelector, setShowBaseMapSelector] = useState(false);
  const [baseMapTileErrors, setBaseMapTileErrors] = useState(0);
  const [baseMapTileLoads, setBaseMapTileLoads] = useState(0);
  const [autoOfflineFallbackActive, setAutoOfflineFallbackActive] =
    useState(false);
  const [showAssetLegend, setShowAssetLegend] = useState(false);
  const [showColorPanel, setShowColorPanel] = useState(false);
  const [showTransparencySlider, setShowTransparencySlider] = useState(false);
  const [showJammerColorPicker, setShowJammerColorPicker] = useState(false);
  const [showDfColorPicker, setShowDfColorPicker] = useState(false);
  const [jammerPopupAlpha, setJammerPopupAlpha] = useState<number>(() => {
    const raw = localStorage.getItem(JAMMER_POPUP_ALPHA_KEY);
    if (!raw) {
      return DEFAULT_JAMMER_POPUP_ALPHA;
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      return DEFAULT_JAMMER_POPUP_ALPHA;
    }

    return Math.max(
      MIN_JAMMER_POPUP_ALPHA,
      Math.min(MAX_JAMMER_POPUP_ALPHA, parsed),
    );
  });
  const [jammerRangeColor, setJammerRangeColor] = useState<string>(() => {
    const raw = localStorage.getItem(JAMMER_RANGE_COLOR_KEY);
    if (!raw) {
      return DEFAULT_JAMMER_RANGE_COLOR;
    }

    const normalized = raw.trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(normalized)) {
      return DEFAULT_JAMMER_RANGE_COLOR;
    }

    return normalized;
  });
  const [dfRangeColor, setDfRangeColor] = useState<string>(() => {
    const raw = localStorage.getItem(DF_RANGE_COLOR_KEY);
    if (!raw) {
      return DEFAULT_DF_RANGE_COLOR;
    }

    const normalized = raw.trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(normalized)) {
      return DEFAULT_DF_RANGE_COLOR;
    }

    return normalized;
  });
  const [assetIconColorOverrides, setAssetIconColorOverrides] = useState<
    Record<string, string>
  >(() => {
    try {
      const raw = localStorage.getItem(ASSET_ICON_COLOR_OVERRIDES_KEY);
      if (!raw) {
        return {};
      }
      const parsed = JSON.parse(raw) as Record<string, string>;
      const sanitized: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (/^#[0-9a-fA-F]{6}$/.test(value)) {
          sanitized[key.toUpperCase()] = value;
        }
      }
      return sanitized;
    } catch {
      return {};
    }
  });


  const [triangulationData, setTriangulationData] =
    useState<BackendTriangulation | null>(null);

  const [heatPoints, setHeatPoints] = useState<
    [number, number, number][]
  >([]);

  const triangulationTimeout =
    useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    // Embedded pages (disableDataLayers) must not open the RF triangulation feed.
    if (disableDataLayers) return;

    const ws = new WebSocket(
      `${getWsBaseUrl()}/ws/rf`
    );

    ws.onopen = () => {
      console.log("✅ Triangulation websocket connected");
    };

    ws.onmessage = (event) => {

      try {

        const msg = JSON.parse(event.data);

        console.log("TRIANGULATION MESSAGE:", msg);

        // backend sends:
        // {
        //   type: "triangulation",
        //   data: {...}
        // }

        if (msg.type === "triangulation") {

          const triangulation = msg.data;

          // existing state
          setTriangulationData(
            triangulation
          );

          if (triangulationTimeout.current) {
            clearTimeout(
              triangulationTimeout.current
            );
          }

          triangulationTimeout.current =
            setTimeout(() => {

              console.log(
                "Clearing stale triangulation"
              );

              setTriangulationData(null);

              setHeatPoints([]);

            }, 3000);


          // =====================================
          // HEATMAP POINTS
          // =====================================

          const points: [
            number,
            number,
            number
          ][] = [];

          // -------------------------------------
          // CENTROID (strongest)
          // -------------------------------------
          //aditya1
          // if (
          //   triangulation.centroid
          // ) {

          //   points.push([
          //     triangulation.centroid.lat,
          //     triangulation.centroid.lon,
          //     1.0,
          //   ]);
          // }

          if (
            triangulation.centroid &&
            triangulation.ellipse
          ) {

            const centerLat =
              triangulation.centroid.lat;

            const centerLon =
              triangulation.centroid.lon;

            const semiMajor =
              triangulation.ellipse.major_axis_m / 6.5;

            const semiMinor =
              triangulation.ellipse.minor_axis_m / 6.5;

            const angleRad =
              -triangulation.ellipse.angle_deg
              * Math.PI
              / 180;

            // Generate heat points
            for (let i = 0; i < 80; i++) {

              // Gaussian-like distribution
              const r =
                Math.sqrt(Math.random());

              const theta =
                Math.random()
                * 2
                * Math.PI;

              // Ellipse coordinates
              let x =
                r
                * semiMajor
                * Math.cos(theta);

              let y =
                r
                * semiMinor
                * Math.sin(theta);

              // Rotate ellipse
              const xr =
                x * Math.cos(angleRad)
                - y * Math.sin(angleRad);

              const yr =
                x * Math.sin(angleRad)
                + y * Math.cos(angleRad);

              // Convert meters → lat/lon
              const lat =
                centerLat
                + (yr / 111320);

              const lon =
                centerLon
                + (
                  xr /
                  (
                    111320
                    * Math.cos(
                      centerLat
                      * Math.PI
                      / 180
                    )
                  )
                );

              // Stronger in center
              const intensity =
                1 - r;

              points.push([
                lat,
                lon,
                intensity,
              ]);
            }
          }

          // -------------------------------------
          // INTERSECTIONS
          // -------------------------------------

          // triangulation.intersections?.forEach(
          //   (p: any) => {

          //     points.push([
          //       p.lat,
          //       p.lon,
          //       0.7,
          //     ]);
          //   }
          // );

          // -------------------------------------
          // STATIONS
          // -------------------------------------

          //     triangulation.stations?.forEach(
          //   (s: any) => {

          //     // =====================================
          //     // Normalize power
          //     // =====================================

          //     const powerNorm =
          //       Math.min(
          //         1,
          //         Math.max(
          //           0,
          //           (100 - Math.abs(s.power ?? -100))
          //             / 40
          //         )
          //       );

          //     // =====================================
          //     // Normalize SNR
          //     // =====================================

          //     const snrNorm =
          //       Math.min(
          //         1,
          //         (s.snr ?? 0) / 40
          //       );

          //     // =====================================
          //     // Combined RF confidence
          //     // =====================================

          //     const intensity =
          //       (powerNorm * 0.7)
          //       + (snrNorm * 0.3);

          //     points.push([
          //       s.lat,
          //       s.lon,
          //       intensity,
          //     ]);
          //   }
          // );

          // =====================================
          // APPEND HISTORY
          // =====================================

          setHeatPoints(prev => [

            ...prev,

            ...points,

          ].slice(-500));
          // setHeatPoints(points);
        }

        // =========================================
        // DF READINGS
        // =========================================

        //     if (msg.type === "df_reading") {

        //       const df = msg.data;

        //       // optional:
        //       // create live RF energy

        //       const intensity =
        //         Math.min(
        //           1,
        //           Math.abs(df.power) / 100
        //         );

        //       // setHeatPoints(prev => [

        //       //   ...prev,

        //       //   [
        //       //     df.lat,
        //       //     df.lon,
        //       //     intensity,
        //       //   ],

        //       // ].slice(-500));
        //       setHeatPoints(prev => {

        //   const next: [
        //     number,
        //     number,
        //     number
        //   ][] = [

        //     ...prev,

        //     [
        //       df.lat,
        //       df.lon,
        //       intensity,
        //     ],
        //   ];

        //   return next.slice(-500);
        // });
        //     }

        if (msg.type === "df_reading") {

          const df = msg.data;

          const intensity =
            Math.min(
              1,
              Math.abs(df.power) / 100
            );

          // no heatmap update here
        }

        //   setTriangulationData(msg.data);

        // }

      } catch (err) {

        console.error(
          "Triangulation websocket parse error",
          err,
        );
      }
    };

    ws.onerror = (err) => {
      console.error(
        "Triangulation websocket error",
        err,
      );
    };

    ws.onclose = () => {
      console.warn(
        "Triangulation websocket disconnected",
      );

      setTriangulationData(null);

      setHeatPoints([]);

      if (triangulationTimeout.current) {
        clearTimeout(
          triangulationTimeout.current
        );
      }
    };

    return () => {
      if (triangulationTimeout.current) {
        clearTimeout(
          triangulationTimeout.current
        );
      }

      setTriangulationData(null);

      setHeatPoints([]);

      ws.close();
    };

  }, []);


  const [jammerControlByAssetId, setJammerControlByAssetId] = useState<
    Record<string, JammerPopupControlState>
  >({});
  const [currentView, setCurrentView] = useState<SavedMapView | null>(null);
  const [savedView, setSavedView] = useState<SavedMapView | null>(() => {
    if (isolatedPreferences) return null;
    try {
      const raw = localStorage.getItem(MAP_SAVED_VIEW_KEY);
      if (!raw) return null;

      const parsed = JSON.parse(raw);

      // 🚨 Strict validation (don’t trust localStorage)
      if (
        parsed &&
        Array.isArray(parsed.center) &&
        parsed.center.length === 2 &&
        Number.isFinite(parsed.center[0]) &&
        Number.isFinite(parsed.center[1]) &&
        Number.isFinite(parsed.zoom)
      ) {
        return {
          center: [parsed.center[0], parsed.center[1]],
          zoom: parsed.zoom,
          baseMapId: typeof parsed.baseMapId === "string" ? parsed.baseMapId : undefined,
          showAssets: typeof parsed.showAssets === "boolean" ? parsed.showAssets : undefined,
          showRangeOverlays: typeof parsed.showRangeOverlays === "boolean" ? parsed.showRangeOverlays : undefined,
          showTriangulationOverlay: typeof parsed.showTriangulationOverlay === "boolean" ? parsed.showTriangulationOverlay : undefined,
          showNodeLabels: typeof parsed.showNodeLabels === "boolean" ? parsed.showNodeLabels : undefined,
        };
      }

      return null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    // Isolated embeds must never write or clear the view saved by other pages.
    if (isolatedPreferences) return;
    if (savedView) {
      localStorage.setItem(MAP_SAVED_VIEW_KEY, JSON.stringify(savedView));
      return;
    }
    localStorage.removeItem(MAP_SAVED_VIEW_KEY);
  }, [savedView]);

  // Restore saved map configuration (base map, toggle states) on mount
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!savedView) return;
    if (savedView.baseMapId) {
      setBaseMapId(BASE_MAP_OPTIONS.some(option => option.id === savedView.baseMapId)
        ? savedView.baseMapId : "osm");
    }
    if (typeof savedView.showAssets === "boolean") {
      setShowAssets(savedView.showAssets);
    }
    if (typeof savedView.showRangeOverlays === "boolean") {
      setShowRangeOverlays(savedView.showRangeOverlays);
    }
    if (typeof savedView.showTriangulationOverlay === "boolean") {
      setShowTriangulationOverlay(savedView.showTriangulationOverlay);
    }
    if (typeof savedView.showNodeLabels === "boolean") {
      setShowNodeLabels(savedView.showNodeLabels);
    }
  }, []); // intentionally empty — run once on mount only

  useEffect(() => {
    if (isolatedPreferences) return;
    localStorage.setItem(MAP_NODE_LABELS_VISIBLE_KEY, String(showNodeLabels));
  }, [showNodeLabels]);

  useEffect(() => {
    if (isolatedPreferences) return;
    localStorage.setItem(JAMMER_POPUP_ALPHA_KEY, jammerPopupAlpha.toString());
  }, [jammerPopupAlpha]);

  useEffect(() => {
    if (isolatedPreferences) return;
    localStorage.setItem(JAMMER_RANGE_COLOR_KEY, jammerRangeColor);
  }, [jammerRangeColor]);

  useEffect(() => {
    if (isolatedPreferences) return;
    localStorage.setItem(DF_RANGE_COLOR_KEY, dfRangeColor);
  }, [dfRangeColor]);

  useEffect(() => {
    if (isolatedPreferences) return;
    localStorage.setItem(
      ASSET_ICON_COLOR_OVERRIDES_KEY,
      JSON.stringify(assetIconColorOverrides),
    );
  }, [assetIconColorOverrides]);

  useEffect(() => {
    const timer = setInterval(() => setBlinkOn((current) => !current), 500);
    return () => clearInterval(timer);
  }, []);


  // const visibleAssets = useMemo(() => {
  //   return (assets ?? []).filter((asset) => {
  //     const matchesDirectionFinder =
  //       !showOnlyDirectionFinders ||
  //       (asset.type ?? "").trim().toUpperCase() === "DIRECTION_FINDER";

  //     const keyword = searchText.trim().toLowerCase();

  //     const matchesSearch =
  //       keyword === "" ||
  //       (asset.name ?? "").toLowerCase().includes(keyword) ||
  //       (asset.type ?? "").toLowerCase().includes(keyword) ||
  //       (asset.status ?? "").toLowerCase().includes(keyword);

  //     const matchesType =
  //       selectedTypes.length === 0 ||
  //       selectedTypes.includes(asset.type ?? "");

  //     const matchesStatus =
  //       selectedStatuses.length === 0 ||
  //       selectedStatuses.includes(asset.status ?? "");

  //     const hasLocation =
  //       asset.latitude != null &&
  //       asset.longitude != null;

  //     const matchesLocation =
  //       !onlyLocatedAssets || hasLocation;

  //     return (
  //       matchesDirectionFinder &&
  //       matchesSearch &&
  //       matchesType &&
  //       matchesStatus &&
  //       matchesLocation
  //     );
  //   });
  // }, [
  //   assets,
  //   showOnlyDirectionFinders,
  //   searchText,
  //   selectedTypes,
  //   selectedStatuses,
  //   onlyLocatedAssets,
  // ]);





  //Search Function





  //   const getDistanceKm = (
  //   lat1: number,
  //   lng1: number,
  //   lat2: number,
  //   lng2: number
  // ) => {
  //   const R = 6371;

  //   const dLat = ((lat2 - lat1) * Math.PI) / 180;
  //   const dLng = ((lng2 - lng1) * Math.PI) / 180;

  //   const a =
  //     Math.sin(dLat / 2) ** 2 +
  //     Math.cos((lat1 * Math.PI) / 180) *
  //       Math.cos((lat2 * Math.PI) / 180) *
  //       Math.sin(dLng / 2) ** 2;

  //   return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  // };


  const getDistanceKm = (
    lat1: number,
    lng1: number,
    lat2: number,
    lng2: number
  ) => {
    const R = 6371;

    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;

    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;

    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };



  // const filteredAssets = useMemo(() => {
  //   const lat = Number(latitude);
  //   const lng = Number(longitude);
  //   const searchRadius = Number(radius);

  //   return visibleAssets
  //     .filter((asset) => {
  //       const keyword = searchText.trim().toLowerCase();

  //         const matchesSearch =
  //           !keyword ||
  //           asset.name?.toLowerCase().includes(keyword) ||
  //           asset.type?.toLowerCase().includes(keyword) ||
  //           asset.status?.toLowerCase().includes(keyword);


  //     const matchesType = (selectedTypes ?? [])
  //   .map((t) => t.trim().toUpperCase())
  //   .includes(assetType);

  // const matchesStatus = (selectedStatuses ?? [])
  //   .map((s) => s.trim().toUpperCase())
  //   .includes(assetStatus);
  //         const hasLocation =
  //           asset.latitude != null &&
  //           asset.longitude != null;

  //         const matchesLocation =
  //           !onlyLocatedAssets || hasLocation;

  //       // Location Radius Filter
  //       let withinRadius = true;

  //       if (
  //         latitude &&
  //         longitude &&
  //         radius &&
  //         hasLocation
  //       ) {
  //         const distance = getDistanceKm(
  //           lat,
  //           lng,
  //           Number(asset.latitude),
  //           Number(asset.longitude)
  //         );

  //         withinRadius = distance <= searchRadius;
  //       }

  //         return (
  //           matchesSearch &&
  //           matchesType &&
  //           matchesStatus &&
  //           matchesLocation &&
  //         withinRadius
  //         );
  //       })
  //     .map((asset) => ({
  //       ...asset,
  //       distance:
  //         latitude &&
  //         longitude &&
  //         asset.latitude != null &&
  //         asset.longitude != null
  //           ? getDistanceKm(
  //               lat,
  //               lng,
  //               Number(asset.latitude),
  //               Number(asset.longitude)
  //             )
  //           : Number.MAX_VALUE,
  //     }))
  //     .sort((a, b) => a.distance - b.distance);
  //   }, [
  //     visibleAssets,
  //     searchText,
  //     selectedTypes,
  //     selectedStatuses,
  //     onlyLocatedAssets,
  //   latitude,
  //   longitude,
  //   radius,
  //   ]);




  // When showOnlyDirectionFinders is set (DF Intelligence page — the prop name is kept for
  // compatibility), only DF-page asset types are rendered: Direction Finder, APU, Jammer, Radar.
  // Markers, popups, range circles and auto-fit all derive from this list.
  // Memoised so downstream hooks keyed on visibleAssets keep a stable reference.
  const visibleAssets = useMemo(
    () =>
      showOnlyDirectionFinders
        ? (assets ?? []).filter((asset) => isDfIntelligenceAssetType(asset.type))
        : assets ?? [],
    [assets, showOnlyDirectionFinders],
  );



  const setJammerControlField = useCallback(
    (assetId: string, field: keyof JammerPopupControlState, value: string) => {
      setJammerControlByAssetId((current) => ({
        ...current,
        [assetId]: {
          ...(current[assetId] ?? DEFAULT_JAMMER_POPUP_CONTROL_STATE),
          [field]: value,
        },
      }));
    },
    [],
  );

  const normalizeStatus = (s: string) => {
    const up = s.toUpperCase().replace(/-/g, "_");
    if (up === "ACK") return "ACKNOWLEDGED";
    return up;
  };

  const displayStatus = (s: string) => {
    const norm = normalizeStatus(s);
    const map: Record<string, string> = {
      NEW: "New",
      ACKNOWLEDGED: "Acknowledged",
      IN_PROGRESS: "In Progress",
      RESOLVED: "Resolved",
    };
    return map[norm] ?? norm;
  };

  const displaySeverity = (s: string) => {
    const norm = s.toUpperCase().trim();
    const map: Record<string, string> = {
      CRITICAL: "Critical",
      HIGH: "High",
      MEDIUM: "Medium",
      LOW: "Low",
    };
    return map[norm] ?? norm;
  };

  const displayAlertType = (s: string) => {
    return (s ?? "")
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const displayCreatedAt = (s: string) => {
    if (!s) return "—";
    const d = new Date(s);
    if (isNaN(d.getTime())) return s;
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  };

  const alertMarkers = alerts.filter((alert) => {
    // const status = String(alert.status ?? "").toUpperCase();
    const status = normalizeStatus(String(alert.status ?? ""));
    const isValidStatus = (status === "NEW" || status === "ACKNOWLEDGED" || status === "IN_PROGRESS" || status === "RESOLVED");
    const hasValidLocation = typeof alert.latitude === "number" && typeof alert.longitude === "number";

    if (!isValidStatus || !hasValidLocation) {
      return false;
    }

    if (timeRange !== "All") {
      const rangeMs = timeRange === "15s" ? 15000 : timeRange === "30s" ? 30000 : 60000;
      const alertTime = new Date(alert.timestamp || alert.created_at || "").getTime();
      if (!isNaN(alertTime) && currentTime - alertTime > rangeMs) {
        return false;
      }
    }

    return true;
  });

  const STATUS_PRIORITY = ["NEW", "ACKNOWLEDGED", "IN_PROGRESS", "RESOLVED"];
  const SEVERITY_PRIORITY = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

  const alertsByLocation = useMemo(() => {
    const map = new Map<string, AlertRecord[]>();
    alertMarkers.forEach(alert => {
      const key = `${Number(alert.latitude).toFixed(5)}_${Number(alert.longitude).toFixed(5)}`;
      const existing = map.get(key) ?? [];
      existing.push(alert);
      map.set(key, existing);
    });
    return map;
  }, [alertMarkers]);

  const topAlertByLocation = useMemo(() => {
    const result = new Map<string, { topAlert: AlertRecord; locationAlerts: AlertRecord[] }>();
    alertsByLocation.forEach((alerts, key) => {
      const highestStatusIndex = Math.min(
        ...alerts.map(a => {
          // const idx = STATUS_PRIORITY.indexOf(String(a.status ?? "").toUpperCase());
          const idx = STATUS_PRIORITY.indexOf(normalizeStatus(String(a.status ?? "")));
          return idx === -1 ? 99 : idx;
        })
      );
      const highestStatus = STATUS_PRIORITY[highestStatusIndex];
      // const alertsAtTopStatus = alerts.filter(
      //   a => String(a.status ?? "").toUpperCase() === highestStatus
      // );
      const alertsAtTopStatus = alerts.filter(
        a => normalizeStatus(String(a.status ?? "")) === highestStatus
      );

      const topAlert = alertsAtTopStatus.sort((a, b) => {
        const ai = SEVERITY_PRIORITY.indexOf(String(a.severity ?? "").toUpperCase());
        const bi = SEVERITY_PRIORITY.indexOf(String(b.severity ?? "").toUpperCase());
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      })[0];
      result.set(key, { topAlert, locationAlerts: alerts });
    });
    return result;
  }, [alertsByLocation]);

  const directionFinderAssets = visibleAssets.filter(
    (asset) => (asset.type ?? "").trim().toUpperCase() === "DIRECTION_FINDER",
  );
  const apuAssets = useMemo(() => {
    return visibleAssets.filter((asset) => {
      const t = (asset.type ?? "").trim().toUpperCase();
      return t === "APU" || t.includes("APU") || t.includes("POSITIONER");
    });
  }, [visibleAssets]);
  const pointerAnchorAsset =
    directionFinderAssets.find((asset) =>
      asset.name?.toLowerCase().includes("bravo east"),
    ) ??
    directionFinderAssets[0] ??
    null;

  const visibleStations = useMemo(() => {
    if (!directionFinderAssets || directionFinderAssets.length === 0) return [];
    return stations.filter((st) =>
      directionFinderAssets.some(
        (asset) =>
          st.system_id === asset.id ||
          st.system_id === asset.name ||
          (asset.signal_source && st.system_id === asset.signal_source) ||
          (Math.abs(st.lat - asset.latitude) < 0.0001 &&
            Math.abs(st.lon - asset.longitude) < 0.0001),
      ),
    );
  }, [stations, directionFinderAssets]);

  const visibleDfBearingLines = useMemo(() => {
    if (!directionFinderAssets || directionFinderAssets.length === 0) return [];
    if (!dfBearingLines) return [];
    return dfBearingLines.filter((line) =>
      directionFinderAssets.some(
        (asset) =>
          line.key.includes(asset.id) ||
          line.key.includes(asset.name) ||
          (asset.signal_source && line.key.includes(asset.signal_source)) ||
          (line.positions &&
            line.positions[0] &&
            Math.abs(line.positions[0][0] - asset.latitude) < 0.0001 &&
            Math.abs(line.positions[0][1] - asset.longitude) < 0.0001),
      ),
    );
  }, [dfBearingLines, directionFinderAssets]);

  const visibleTriangulation = useMemo(() => {
    if (!directionFinderAssets || directionFinderAssets.length === 0) return null;
    if (!triangulation) return null;
    const filteredRays = (triangulation.rays ?? []).filter((ray) =>
      directionFinderAssets.some(
        (asset) =>
          ray.source_id.includes(asset.id) ||
          ray.source_id.includes(asset.name) ||
          (asset.signal_source && ray.source_id.includes(asset.signal_source)) ||
          (Math.abs(ray.source_latitude - asset.latitude) < 0.0001 &&
            Math.abs(ray.source_longitude - asset.longitude) < 0.0001),
      ),
    );
    return { ...triangulation, rays: filteredRays };
  }, [triangulation, directionFinderAssets]);

  const visibleTriangulationData = useMemo(() => {
    if (!directionFinderAssets || directionFinderAssets.length === 0) return null;
    if (!triangulationData) return null;
    const filteredRays = (triangulationData.rays ?? []).filter((ray) =>
      directionFinderAssets.some(
        (asset) =>
          ray.source_id.includes(asset.id) ||
          ray.source_id.includes(asset.name) ||
          (asset.signal_source && ray.source_id.includes(asset.signal_source)) ||
          (Math.abs(ray.source_latitude - asset.latitude) < 0.0001 &&
            Math.abs(ray.source_longitude - asset.longitude) < 0.0001),
      ),
    );
    return { ...triangulationData, rays: filteredRays };
  }, [triangulationData, directionFinderAssets]);
  const latestTcpFrame = useMemo(() => {
    if (tcpRecentMessages.length === 0) {
      return null;
    }

    return tcpRecentMessages.reduce((latest, current) => {
      const latestTs = latest.received_at
        ? new Date(latest.received_at).getTime()
        : Number.NEGATIVE_INFINITY;
      const currentTs = current.received_at
        ? new Date(current.received_at).getTime()
        : Number.NEGATIVE_INFINITY;
      return currentTs > latestTs ? current : latest;
    });
  }, [tcpRecentMessages]);
  const latestTcpFrameWithBearing = useMemo(() => {
    if (!latestTcpFrame) {
      return null;
    }

    const extracted = extractTcpBearing(latestTcpFrame.parsed_fields);
    if (!extracted) {
      return null;
    }

    return {
      frame: latestTcpFrame,
      ...extracted,
    };
  }, [latestTcpFrame]);
  const tcpPointerLine = useMemo(() => {
    if (!pointerAnchorAsset || !latestTcpFrameWithBearing) {
      return null;
    }

    const start: [number, number] = [
      pointerAnchorAsset.latitude,
      pointerAnchorAsset.longitude,
    ];
    const end = destinationPointFromBearing(
      start,
      latestTcpFrameWithBearing.bearingDeg,
      TCP_DF_LINE_DISTANCE_METERS,
    );

    return {
      start,
      end,
    };
  }, [pointerAnchorAsset, latestTcpFrameWithBearing]);
  const jammerAssets = visibleAssets.filter((asset) =>
    isJammerAssetType(asset.type),
  );
  const activeJammerAssets = useMemo(
    () =>
      jammerAssets.filter((asset) => {
        const lifecycleState = String(
          jammerLifecycleByAssetId[asset.id] ?? "",
        ).toUpperCase();
        return lifecycleState === "JAMMING";
      }),
    [jammerAssets, jammerLifecycleByAssetId],
  );
  const activeJammerAssetsWithRange = useMemo(
    () =>
      activeJammerAssets.flatMap((asset) => {
        const radiusM = getAssetCircleRadiusMeters(asset);
        if (!radiusM) {
          return [];
        }
        return [{ asset, radiusM }];
      }),
    [activeJammerAssets],
  );
  const jammerRangeSpokes = useMemo(
    () =>
      activeJammerAssetsWithRange.flatMap(({ asset, radiusM }) => {
        const center: [number, number] = [asset.latitude, asset.longitude];
        return Array.from({ length: JAMMER_RANGE_SPOKE_COUNT }, (_, index) => {
          const bearing = (360 / JAMMER_RANGE_SPOKE_COUNT) * index;
          const perimeter = destinationPointFromBearing(
            center,
            bearing,
            radiusM,
          );
          return {
            key: `jammer-spoke-${asset.id}-${index}`,
            center,
            perimeter,
          };
        });
      }),
    [activeJammerAssetsWithRange],
  );
  const assetTypeLegend = useMemo(() => {
    const seen = new Set<string>();
    for (const asset of visibleAssets) {
      const typeKey = (asset.type ?? "").trim().toUpperCase() || "UNKNOWN";
      seen.add(typeKey);
    }

    const orderedKnown = ASSET_TYPE_ORDER.filter((typeKey) =>
      seen.has(typeKey),
    ).map((typeKey) => {
      const base = ASSET_TYPE_SETTINGS[typeKey];
      const overrideColor = assetIconColorOverrides[typeKey];
      return [
        typeKey,
        {
          ...base,
          markerColor:
            overrideColor ??
            (typeKey === "DIRECTION_FINDER" ? dfRangeColor : base.markerColor),
        },
      ] as [string, AssetTypeSettings];
    });

    const unknown = Array.from(seen)
      .filter((typeKey) => !ASSET_TYPE_SETTINGS[typeKey])
      .map((typeKey) => {
        const base = getAssetTypeSettings(typeKey);
        const overrideColor = assetIconColorOverrides[typeKey];
        return [
          typeKey,
          {
            ...base,
            markerColor: overrideColor ?? base.markerColor,
          },
        ] as [string, AssetTypeSettings];
      });

    return [...orderedKnown, ...unknown];
  }, [assetIconColorOverrides, dfRangeColor, visibleAssets]);
  const hasAlertMarkers = alertMarkers.length > 0;
  const hasAssets = visibleAssets.length > 0;
  const hasSignals = signals.length > 0;
  const hasHeatCells = heatCells.length > 0;
  const hasCoverage = coveragePoints.length > 0;
  const triangulationCentroid: [number, number] | null =
    typeof visibleTriangulation?.centroid_latitude === "number" &&
      typeof visibleTriangulation?.centroid_longitude === "number"
      ? [visibleTriangulation.centroid_latitude, visibleTriangulation.centroid_longitude]
      : null;
  const triangulationPolygon =
    visibleTriangulation?.roi_polygon?.map(
      (point) => [point.latitude, point.longitude] as [number, number],
    ) ?? [];
  const triangulationIntersections = visibleTriangulation?.intersections ?? [];
  const triangulationRayColorBySource = useMemo(() => {
    const bySource = new Map<string, string>();
    let index = 0;
    for (const ray of visibleTriangulation?.rays ?? []) {
      if (!bySource.has(ray.source_id)) {
        bySource.set(
          ray.source_id,
          TRIANGULATION_RAY_COLORS[index % TRIANGULATION_RAY_COLORS.length],
        );
        index += 1;
      }
    }
    return bySource;
  }, [triangulation]);
  const triangulationLegendEntries = useMemo(
    () =>
      Array.from(triangulationRayColorBySource.entries())
        .map(([sourceId, color]) => ({ sourceId, color }))
        .sort((left, right) => left.sourceId.localeCompare(right.sourceId)),
    [triangulationRayColorBySource],
  );
  const lowZoomStyleScale = useMemo(() => {
    if (mapZoom <= 9) return 1.5;
    if (mapZoom <= 11) return 1.3;
    if (mapZoom <= 13) return 1.15;
    return 1;
  }, [mapZoom]);
  const mapCenter: [number, number] = useMemo(
    () =>
    (triangulationCentroid
      ? triangulationCentroid
      // Live alerts deliberately do not feed the map centre: it follows
      // mapCenter until the operator moves the map, so an alert-derived centre
      // re-centred the map on every new alert.
      : hasAssets
        ? [visibleAssets[0].latitude, visibleAssets[0].longitude]
        : hasSignals
          ? [signals[0].latitude, signals[0].longitude]
          : hasHeatCells
            ? [heatCells[0].latitude_bucket, heatCells[0].longitude_bucket]
            : hasCoverage
              ? [coveragePoints[0].latitude, coveragePoints[0].longitude]
              : defaultCenter),
    [
      triangulationCentroid,
      hasAssets,
      hasSignals,
      hasHeatCells,
      hasCoverage,
      visibleAssets,
      signals,
      heatCells,
      coveragePoints,
      defaultCenter,
    ],
  );
  const hasSavedView = !disableSavedView && savedView !== null;
  const safeInitialCenter: [number, number] = (() => {
    const candidate = hasSavedView ? savedView?.center : mapCenter;

    if (
      Array.isArray(candidate) &&
      candidate.length === 2 &&
      Number.isFinite(candidate[0]) &&
      Number.isFinite(candidate[1])
    ) {
      return [candidate[0], candidate[1]];
    }

    return [28.6139, 77.2090]; // fallback (Delhi)
  })();
  const initialMapZoom = hasSavedView ? (savedView as SavedMapView).zoom : 13;
  const selectedBaseMap =
    availableBaseMaps.find((option) => option.id === baseMapId) ??
    (baseMapId === 'offline-local' ? BASE_MAP_OPTIONS.find(option => option.id === 'offline-blank')! : BASE_MAP_OPTIONS[0]);
  const selectedBaseMapUrl =
    mode === "dark" && selectedBaseMap.darkUrl
      ? selectedBaseMap.darkUrl
      : selectedBaseMap.url;
  const selectedBaseMapClassName =
    mode === "dark" && selectedBaseMap.useDarkFilter
      ? "map-tiles-dark-filter"
      : undefined;
  const mapDarkFilterClass =
    mode === "dark" && selectedBaseMap.useDarkFilter ? "map-theme-dark" : "";
  const isOfflineBaseMap =
    baseMapId === "offline-local" || baseMapId === "offline-blank";
  const activeShapeMenuTop =
    activeDrawShape === "polyline"
      ? 50
      : activeDrawShape === "polygon"
        ? 80
        : activeDrawShape === "circle"
          ? 110
          : 50;
  const activeShapeColor =
    activeDrawShape === "polygon"
      ? polygonColor
      : activeDrawShape === "polyline"
        ? polylineColor
        : circleColor;
  const activeShapeLabel =
    activeDrawShape === "polygon"
      ? "Polygon"
      : activeDrawShape === "polyline"
        ? "Line"
        : "Circle";
  const handleBaseMapTileError = useCallback(() => {
    setBaseMapTileErrors((current) => current + 1);
  }, []);
  const handleBaseMapTileLoad = useCallback(() => {
    setBaseMapTileLoads((current) => current + 1);
  }, []);
  const handleBaseMapSelectionChange = useCallback((nextBaseMapId: string) => {
    setAutoOfflineFallbackActive(false);
    setBaseMapId(nextBaseMapId);
  }, []);
  const handleSaveCurrentView = useCallback(() => {
    // Toggle: if a view is already saved, clear it
    if (savedView) {
      setSavedView(null);
      try {
        localStorage.removeItem(MAP_SAVED_VIEW_KEY);
      } catch { /* ignore */ }
      return;
    }

    const map = mapRef.current;

    // Capture the real Leaflet viewport at click-time so saving does not depend
    // on moveend/zoomend having already updated React state.
    if (map) {
      const center = map.getCenter();
      const zoom = map.getZoom();

      if (
        Number.isFinite(center.lat) &&
        Number.isFinite(center.lng) &&
        Number.isFinite(zoom)
      ) {
        const nextView: SavedMapView = {
          center: [center.lat, center.lng],
          zoom,
          baseMapId,
          showAssets,
          showRangeOverlays,
          showTriangulationOverlay,
          showNodeLabels,
        };

        setCurrentView(nextView);
        setSavedView(nextView);

        // Persist immediately as well as through the savedView effect.
        try {
          localStorage.setItem(MAP_SAVED_VIEW_KEY, JSON.stringify(nextView));
        } catch (error) {
          console.warn("Unable to save map view", error);
        }
        return;
      }
    }

    // Fallback for the brief interval before mapRef is available.
    if (currentView) {
      const fallbackView: SavedMapView = {
        ...currentView,
        baseMapId,
        showAssets,
        showRangeOverlays,
        showTriangulationOverlay,
        showNodeLabels,
      };
      setSavedView(fallbackView);
      try {
        localStorage.setItem(MAP_SAVED_VIEW_KEY, JSON.stringify(fallbackView));
      } catch (error) {
        console.warn("Unable to save map view", error);
      }
    }
  }, [savedView, currentView, baseMapId, showAssets, showRangeOverlays, showTriangulationOverlay, showNodeLabels]);

  const handleResetView = useCallback(() => {
    setResetCounter((current) => current + 1);
  }, []);
  const handleActiveShapeColorChange = useCallback(
    (color: string) => {
      if (activeDrawShape === "polygon") {
        setPolygonColor(color);
        return;
      }
      if (activeDrawShape === "polyline") {
        setPolylineColor(color);
        return;
      }
      if (activeDrawShape === "circle") {
        setCircleColor(color);
      }
    },
    [activeDrawShape],
  );

  useEffect(() => {
    setBaseMapTileErrors(0);
    setBaseMapTileLoads(0);
  }, [baseMapId, mode]);

  useEffect(() => {
    if (!isOfflineBaseMap && baseMapTileLoads > 0) {
      setAutoOfflineFallbackActive(false);
    }
  }, [isOfflineBaseMap, baseMapTileLoads]);

  useEffect(() => {
    if (baseMapId === "offline-blank" || baseMapTileLoads > 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      setBaseMapId((current) => {
        if (current === "offline-blank") {
          return current;
        }
        setAutoOfflineFallbackActive(true);
        return current !== "offline-local" && offlineMapConfig?.enabled ? "offline-local" : "offline-blank";
      });
    }, 12000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [baseMapId, baseMapTileLoads, offlineMapConfig?.enabled]);

  useEffect(() => {
    // A connected LAN does not imply internet access. Keep the fallback until
    // the operator selects another source instead of repeatedly blanking it.
    const handleOffline = () => {
      if (isOfflineBaseMap) return;
      setAutoOfflineFallbackActive(true);
      setBaseMapId(offlineMapConfig?.enabled ? "offline-local" : "offline-blank");
    };
    if (!navigator.onLine) handleOffline();
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("offline", handleOffline);
    };
  }, [isOfflineBaseMap, offlineMapConfig?.enabled]);

  useEffect(() => {
    if (baseMapTileErrors < 2 || baseMapId === "offline-blank") {
      return;
    }

    // Do not carry failures from the previous provider into the local layer.
    setBaseMapTileErrors(0);
    if (baseMapId !== "offline-local" && offlineMapConfig?.enabled) {
      setAutoOfflineFallbackActive(true);
      setBaseMapId("offline-local");
      return;
    }

    setAutoOfflineFallbackActive(true);
    setBaseMapId("offline-blank");
  }, [baseMapId, baseMapTileErrors, offlineMapConfig?.enabled]);
  const resetFitPoints: Array<[number, number]> = useMemo(() => {
    if (resetFitPointsOverride) return resetFitPointsOverride;
    const points: Array<[number, number]> = [];

    if (showAlerts) {
      for (const alert of alertMarkers) {
        points.push([alert.latitude as number, alert.longitude as number]);
      }
    }

    if (showAssets) {
      for (const asset of visibleAssets) {
        points.push([asset.latitude, asset.longitude]);
      }
    }

    if (showSignals) {
      for (const signal of signals) {
        points.push([signal.latitude, signal.longitude]);
      }

      if (showHeatOverlay) {
        for (const cell of heatCells) {
          points.push([cell.latitude_bucket, cell.longitude_bucket]);
        }
      }

      // if (showTriangulationOverlay) {
      //   if (triangulationCentroid) {
      //     points.push(triangulationCentroid);
      //   }

      //   for (const point of triangulationPolygon) {
      //     points.push(point);
      //   }

      //   for (const point of triangulationIntersections) {
      //     points.push([point.latitude, point.longitude]);
      //   }
      // }

    }

    for (const point of coveragePoints) {
      points.push([point.latitude, point.longitude]);
    }

    return points;
  }, [
    alertMarkers,
    visibleAssets,
    signals,
    heatCells,
    triangulationCentroid,
    triangulationPolygon,
    triangulationIntersections,
    coveragePoints,
    showAlerts,
    showAssets,
    showSignals,
    showHeatOverlay,
    showTriangulationOverlay,
    resetFitPointsOverride,
  ]);


  const assetPoint = safePoint(
    visibleAssets[0]?.latitude,
    visibleAssets[0]?.longitude
  );

  //   const dfBearingLines = useMemo(() => {
  //   return Object.values(latestBySystem)
  //     .filter((rec) => !isNaN(rec.doa))
  //     .map((rec) => {
  //       const start: [number, number] = [rec.lat, rec.lon];

  //       const end = destinationPointFromBearing(
  //         start,
  //         rec.doa,
  //         5000
  //       );

  //       return {
  //         key: `${rec.system_id}-${rec.timestamp}`,
  //         positions: [start, end],
  //         bearing: rec.doa,
  //         power: rec.power,
  //         timestamp: rec.timestamp ?? "",
  //       };
  //     });
  // }, [latestBySystem]);

  const getCleanDfName = useCallback((rawId: string, defaultIdx: number = 0) => {
    if (!rawId) return directionFinderAssets[defaultIdx]?.name || `DF ${defaultIdx + 1}`;

    const allCandidates: {
      id?: string;
      name?: string;
      system_id?: string;
      signal_source?: string;
    }[] = [
        ...assets.map((asset) => ({
          ...asset,
          signal_source: asset.signal_source ?? undefined,
        })),
      ];

    const matched = allCandidates.find(
      (a) => {
        const id = a.id || a.system_id || "";
        const name = a.name || "";
        const sig = a.signal_source || "";
        if (!id && !name && !sig) return false;
        if (rawId === id || rawId === name || rawId === sig) return true;
        if (id && (rawId.includes(id) || id.includes(rawId))) return true;
        if (name && (rawId.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(rawId.toLowerCase()))) return true;
        if (sig && (rawId.includes(sig) || sig.includes(rawId))) return true;
        return false;
      }
    );

    if (matched && matched.name) return matched.name;
    if (matched && (matched.id || matched.system_id)) return matched.id || matched.system_id;

    const clean = rawId.replace(/^(station-|dfline-|ray-|lob-overlay-int-|dfnode-|df-)/i, "").trim();
    if (clean && clean !== rawId) {
      const cleanMatched = allCandidates.find(
        (a) => {
          const id = a.id || a.system_id || "";
          const name = a.name || "";
          if (id && (id.toLowerCase().includes(clean.toLowerCase()) || clean.toLowerCase().includes(id.toLowerCase()))) return true;
          if (name && (name.toLowerCase().includes(clean.toLowerCase()) || clean.toLowerCase().includes(name.toLowerCase()))) return true;
          return false;
        }
      );
      if (cleanMatched && cleanMatched.name) return cleanMatched.name;
    }

    if (clean && !clean.match(/^\d+$/)) return clean;
    return directionFinderAssets[defaultIdx]?.name || `DF ${defaultIdx + 1}`;
  }, [directionFinderAssets, assets, stations, dfSensorMarkers]);

  const lobIntersections = useMemo(() => {
    if (!showTriangulationOverlay) return [];
    if (!directionFinderAssets || directionFinderAssets.length === 0) return [];

    const segments: { id: string; p1: [number, number]; p2: [number, number] }[] = [];

    if (visibleStations && visibleStations.length > 0) {
      visibleStations.forEach((st, idx) => {
        if (
          Number.isFinite(st.lat) &&
          Number.isFinite(st.lon) &&
          typeof st.bearing === "number" &&
          !isNaN(st.bearing) &&
          Number.isFinite(st.bearing)
        ) {
          const coords = getBearingLine(st.lat, st.lon, st.bearing, 150);
          if (coords && coords.length >= 2) {
            segments.push({
              id: st.system_id || `station-${idx}`,
              p1: coords[0],
              p2: coords[1],
            });
          }
        }
      });
    }

    if (visibleDfBearingLines && visibleDfBearingLines.length > 0) {
      visibleDfBearingLines.forEach((l, idx) => {
        if (l.positions && l.positions.length >= 2) {
          const p1 = l.positions[0];
          const p2 = l.positions[1];
          if (
            Number.isFinite(p1?.[0]) &&
            Number.isFinite(p1?.[1]) &&
            Number.isFinite(p2?.[0]) &&
            Number.isFinite(p2?.[1])
          ) {
            const isDup = segments.some(
              (ex) =>
                Math.abs(ex.p1[0] - p1[0]) < 1e-5 &&
                Math.abs(ex.p1[1] - p1[1]) < 1e-5 &&
                Math.abs(ex.p2[0] - p2[0]) < 1e-5 &&
                Math.abs(ex.p2[1] - p2[1]) < 1e-5
            );
            if (!isDup) {
              segments.push({
                id: l.key || `dfline-${idx}`,
                p1: [p1[0], p1[1]],
                p2: [p2[0], p2[1]],
              });
            }
          }
        }
      });
    }

    if (showSignals && visibleTriangulation?.rays && visibleTriangulation.rays.length > 0) {
      visibleTriangulation.rays.forEach((ray, idx) => {
        if (
          Number.isFinite(ray.source_latitude) &&
          Number.isFinite(ray.source_longitude) &&
          Number.isFinite(ray.end_latitude) &&
          Number.isFinite(ray.end_longitude)
        ) {
          const isDup = segments.some(
            (ex) =>
              Math.abs(ex.p1[0] - ray.source_latitude) < 1e-5 &&
              Math.abs(ex.p1[1] - ray.source_longitude) < 1e-5 &&
              Math.abs(ex.p2[0] - ray.end_latitude) < 1e-5 &&
              Math.abs(ex.p2[1] - ray.end_longitude) < 1e-5
          );
          if (!isDup) {
            segments.push({
              id: ray.source_id || `ray-${idx}`,
              p1: [ray.source_latitude, ray.source_longitude],
              p2: [ray.end_latitude, ray.end_longitude],
            });
          }
        }
      });
    }

    if (segments.length < 2) return [];

    const results: {
      id: string;
      lat: number;
      lon: number;
      df1?: string;
      df2?: string;
      distanceKm?: number;
      dfDistances?: { name: string; distanceKm: number }[];
    }[] = [];

    for (let i = 0; i < segments.length; i++) {
      for (let j = i + 1; j < segments.length; j++) {
        const s1 = segments[i];
        const s2 = segments[j];

        const x1 = s1.p1[1], y1 = s1.p1[0];
        const x2 = s1.p2[1], y2 = s1.p2[0];
        const x3 = s2.p1[1], y3 = s2.p1[0];
        const x4 = s2.p2[1], y4 = s2.p2[0];

        const dx1 = x2 - x1, dy1 = y2 - y1;
        const dx2 = x4 - x3, dy2 = y4 - y3;

        const det = dx1 * dy2 - dy1 * dx2;
        if (Math.abs(det) < 1e-10) continue;

        const t = ((x3 - x1) * dy2 - (y3 - y1) * dx2) / det;
        const u = ((x3 - x1) * dy1 - (y3 - y1) * dx1) / det;

        if (t < 0 || t > 1 || u < 0 || u > 1) continue;

        const lon_int = x1 + t * dx1;
        const lat_int = y1 + t * dy1;

        if (
          !Number.isFinite(lat_int) ||
          !Number.isFinite(lon_int) ||
          isNaN(lat_int) ||
          isNaN(lon_int) ||
          Math.abs(lat_int) > 90 ||
          Math.abs(lon_int) > 180
        ) {
          continue;
        }

        const existing = results.find(
          (ex) =>
            Math.abs(ex.lat - lat_int) < 1e-6 &&
            Math.abs(ex.lon - lon_int) < 1e-6
        );

        const matchingDfDistances: { name: string; distanceKm: number }[] = [];

        // Evaluate all active segments to find every bearing line passing through this intersection
        segments.forEach((seg, segIdx) => {
          const sx1 = seg.p1[1];
          const sy1 = seg.p1[0];
          const sx2 = seg.p2[1];
          const sy2 = seg.p2[0];
          const sdx = sx2 - sx1;
          const sdy = sy2 - sy1;
          const slenSq = sdx * sdx + sdy * sdy;
          if (slenSq < 1e-12) return;

          const st = ((lon_int - sx1) * sdx + (lat_int - sy1) * sdy) / slenSq;
          if (st < -1e-5 || st > 1 + 1e-5) return;

          const scx = sx1 + Math.max(0, Math.min(1, st)) * sdx;
          const scy = sy1 + Math.max(0, Math.min(1, st)) * sdy;
          const sdistSq = (lon_int - scx) * (lon_int - scx) + (lat_int - scy) * (lat_int - scy);

          // Within precision tolerance (~1e-5 deg, ~1 meter)
          if (sdistSq <= 1e-10) {
            let dfName = getCleanDfName(seg.id, segIdx);
            let originLat = seg.p1[0];
            let originLon = seg.p1[1];
            if (!Number.isFinite(originLat) || !Number.isFinite(originLon)) {
              if (directionFinderAssets[segIdx]) {
                originLat = directionFinderAssets[segIdx].latitude;
                originLon = directionFinderAssets[segIdx].longitude;
              }
            }

            if (
              Number.isFinite(originLat) &&
              Number.isFinite(originLon) &&
              typeof dfName === "string" &&
              dfName.trim() !== ""
            ) {
              const dKm =
                L.latLng(originLat, originLon).distanceTo(
                  L.latLng(lat_int, lon_int)
                ) / 1000;

              if (!matchingDfDistances.some((d) => d.name === dfName)) {
                matchingDfDistances.push({
                  name: dfName,
                  distanceKm: dKm,
                });
              }
            }
          }
        });

        // Ensure at least the generating segments s1 and s2 are included
        let df1Label = getCleanDfName(s1.id, 0) || "DF 1";
        let df2Label = getCleanDfName(s2.id, 1) || "DF 2";

        if (df1Label === df2Label && directionFinderAssets.length >= 2) {
          df1Label =
            directionFinderAssets[0].name ||
            directionFinderAssets[0].id ||
            "DF 1";

          df2Label =
            directionFinderAssets[1].name ||
            directionFinderAssets[1].id ||
            "DF 2";
        }

        if (
          Number.isFinite(s1.p1[0]) &&
          Number.isFinite(s1.p1[1]) &&
          !matchingDfDistances.some((d) => d.name === df1Label)
        ) {
          const dKm =
            L.latLng(s1.p1[0], s1.p1[1]).distanceTo(
              L.latLng(lat_int, lon_int)
            ) / 1000;

          matchingDfDistances.push({
            name: df1Label,
            distanceKm: dKm,
          });
        }

        if (
          Number.isFinite(s2.p1[0]) &&
          Number.isFinite(s2.p1[1]) &&
          !matchingDfDistances.some((d) => d.name === df2Label)
        ) {
          const dKm =
            L.latLng(s2.p1[0], s2.p1[1]).distanceTo(
              L.latLng(lat_int, lon_int)
            ) / 1000;

          matchingDfDistances.push({
            name: df2Label,
            distanceKm: dKm,
          });
        }



        if (existing) {
          if (existing.dfDistances) {
            matchingDfDistances.forEach((d) => {
              if (!existing.dfDistances!.some((exD) => exD.name === d.name)) {
                existing.dfDistances!.push(d);
              }
            });
            if (existing.dfDistances.length >= 2) {
              existing.df1 = existing.dfDistances[0].name;
              existing.df2 = existing.dfDistances.slice(1).map((d) => d.name).join(" ↔ ");
            }
          }
        } else {
          results.push({
            id: `lob-overlay-int-${s1.id}-${s2.id}-${results.length}`,
            lat: lat_int,
            lon: lon_int,
            df1: matchingDfDistances[0]?.name || df1Label,
            df2: matchingDfDistances.length > 1
              ? matchingDfDistances.slice(1).map((d) => d.name).join(" ↔ ")
              : df2Label,
            distanceKm: matchingDfDistances[0]?.distanceKm,
            dfDistances: matchingDfDistances,
          });
        }
      }
    }

    return results;
  }, [showTriangulationOverlay, directionFinderAssets, visibleStations, visibleDfBearingLines, showSignals, visibleTriangulation, getCleanDfName]);

  // Heatmap derived from the SAME intersections drawn on the map (orange dots),
  // so the heat can never drift away from the bearing lines. The backend
  // centroid is not used here: it was computed in flat lat/lon degrees and
  // landed away from the true (geodesic) line intersections.
  const lobHeat = useMemo<{ points: [number, number, number][]; radiusM: number }>(() => {
    if (!showTriangulationOverlay || lobIntersections.length === 0) return { points: [], radiusM: 0 };

    const n = lobIntersections.length;
    const cLat = lobIntersections.reduce((s, p) => s + p.lat, 0) / n;
    const cLon = lobIntersections.reduce((s, p) => s + p.lon, 0) / n;
    const mPerDegLat = 111320;
    const mPerDegLon = 111320 * Math.cos((cLat * Math.PI) / 180);

    // RMS scatter of the intersections around their centroid (metres).
    const rms = Math.sqrt(
      lobIntersections.reduce((s, p) => {
        const dy = (p.lat - cLat) * mPerDegLat;
        const dx = (p.lon - cLon) * mPerDegLon;
        return s + dx * dx + dy * dy;
      }, 0) / n,
    );
    const sigmaM = Math.max(150, rms);

    const pts: [number, number, number][] = [[cLat, cLon, 1.0]];
    lobIntersections.forEach((p) => pts.push([p.lat, p.lon, 0.6]));
    // The heat must stay INSIDE the intersection triangle at every zoom. For a
    // triangle the incircle is ~0.5 * sigma, so ring (0.2) + blob (0.2 + 0.2
    // blur) stays within it. RFHeatmap converts this metre radius to pixels.
    const ringM = sigmaM * 0.2;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      pts.push([
        cLat + (Math.sin(a) * ringM) / mPerDegLat,
        cLon + (Math.cos(a) * ringM) / mPerDegLon,
        0.35,
      ]);
    }
    return { points: pts, radiusM: sigmaM * 0.2 };
  }, [showTriangulationOverlay, lobIntersections]);

  const panelIntersections = useMemo(() => {
    const list: { id: string; lat: number; lon: number; df1: string; df2: string; dfDistances?: { name: string; distanceKm: number }[] }[] = [];

    lobIntersections.forEach((pt) => {
      let df1 = pt.df1
        ? (getCleanDfName(pt.df1, 0) || "DF 1")
        : (directionFinderAssets[0]?.name || "DF 1");

      let df2 = pt.df2
        ? (getCleanDfName(pt.df2, 1) || "DF 2")
        : (directionFinderAssets[1]?.name || "DF 2");
      if (df1 === df2 && directionFinderAssets.length >= 2) {
        df1 = directionFinderAssets[0].name || directionFinderAssets[0].id || "DF 1";
        df2 = directionFinderAssets[1].name || directionFinderAssets[1].id || "DF 2";
      }
      list.push({
        id: pt.id,
        lat: pt.lat,
        lon: pt.lon,
        df1,
        df2,
        dfDistances: pt.dfDistances,
      });
    });

    triangulationIntersections.forEach((pt: any, idx: number) => {
      const lat =
        typeof pt.latitude === "number"
          ? pt.latitude
          : pt.lat;

      const lon =
        typeof pt.longitude === "number"
          ? pt.longitude
          : pt.lon;

      if (typeof lat !== "number" || typeof lon !== "number") {
        return;
      }

      const isDup = list.some(
        (ex) => Math.abs(ex.lat - lat) < 1e-6 && Math.abs(ex.lon - lon) < 1e-6
      );
      if (!isDup) {
        const sources = pt.sourceSystemIds || pt.sourceSensorIds || [];
        // let df1 = sources[0] ? getCleanDfName(sources[0], 0) : (directionFinderAssets[0]?.name || "DF 1");
        // let df2 = sources[1] ? getCleanDfName(sources[1], 1) : (directionFinderAssets[1]?.name || "DF 2");

        let df1 = sources[0]
          ? (getCleanDfName(sources[0], 0) || "DF 1")
          : (directionFinderAssets[0]?.name || "DF 1");

        let df2 = sources[1]
          ? (getCleanDfName(sources[1], 1) || "DF 2")
          : (directionFinderAssets[1]?.name || "DF 2");
        if (df1 === df2 && directionFinderAssets.length >= 2) {
          df1 = directionFinderAssets[0].name || directionFinderAssets[0].id || "DF 1";
          df2 = directionFinderAssets[1].name || directionFinderAssets[1].id || "DF 2";
        }

        const intDistances: { name: string; distanceKm: number }[] = [];
        [df1, df2].forEach((name) => {
          const asset = directionFinderAssets.find((a) => {
            const aName = (a.name || a.id || "").trim().toLowerCase();
            const target = (name || "").trim().toLowerCase();
            return aName === target || aName.includes(target) || target.includes(aName);
          });
          const aLat = asset?.latitude ?? (asset as any)?.lat;
          const aLon = asset?.longitude ?? (asset as any)?.lon;
          if (Number.isFinite(aLat) && Number.isFinite(aLon)) {
            const dKm = L.latLng(aLat, aLon).distanceTo(L.latLng(lat, lon)) / 1000;
            if (!intDistances.some((d) => d.name === (asset?.name || name))) {
              // intDistances.push({ name: asset?.name || name, distanceKm: dKm });
              const distanceName = asset?.name || name;

              if (distanceName) {
                intDistances.push({
                  name: distanceName,
                  distanceKm: dKm,
                });
              }
            }
          }
        });

        list.push({
          id: `backend-int-${idx}`,
          lat,
          lon,
          df1,
          df2,
          dfDistances: intDistances.length > 0 ? intDistances : undefined,
        });
      }
    });

    return list;
  }, [lobIntersections, triangulationIntersections, directionFinderAssets, getCleanDfName]);

  useEffect(() => {
    if (!showTriangulationOverlay) return;
    processActiveIntersections(panelIntersections);
  }, [showTriangulationOverlay, panelIntersections]);

  const backendTriangulationInfo = useMemo(() => {
    if (!showTriangulationOverlay) {
      return { centroid: null, stationChain: "" };
    }

    let centroid: { lat: number; lon: number } | null = null;
    if (
      typeof (visibleTriangulationData as any)?.centroid?.lat === "number" &&
      typeof (visibleTriangulationData as any)?.centroid?.lon === "number"
    ) {
      centroid = {
        lat: (visibleTriangulationData as any).centroid.lat,
        lon: (visibleTriangulationData as any).centroid.lon,
      };
    } else if (
      typeof (triangulationData as any)?.centroid?.lat === "number" &&
      typeof (triangulationData as any)?.centroid?.lon === "number"
    ) {
      centroid = {
        lat: (triangulationData as any).centroid.lat,
        lon: (triangulationData as any).centroid.lon,
      };
    } else if (
      typeof visibleTriangulation?.centroid_latitude === "number" &&
      typeof visibleTriangulation?.centroid_longitude === "number"
    ) {
      centroid = {
        lat: visibleTriangulation.centroid_latitude,
        lon: visibleTriangulation.centroid_longitude,
      };
    }

    let stationNames: string[] = [];
    const rawStations = (triangulationData as any)?.stations; if (Array.isArray(rawStations) && rawStations.length >= 2) { stationNames = rawStations.map((st: any, idx: number) => getCleanDfName(st.system_id || st.id, idx)).filter((name): name is string => typeof name === "string" && name.trim().length > 0); } else if (panelIntersections && panelIntersections.length > 0) { stationNames = Array.from(new Set(panelIntersections.flatMap((item) => [item.df1, ...(item.df2 ? item.df2.split(" ↔ ") : []),]))); } else { stationNames = []; }

    const stationChain = stationNames.length >= 2 ? stationNames.join(" ↔ ") : "";

    return {
      centroid,
      stationChain,
    };
  }, [showTriangulationOverlay, visibleTriangulationData, triangulationData, visibleTriangulation, panelIntersections, getCleanDfName]);

  // ── MODULAR COMPASS OVERLAY DEFINITIONS & GEOMETRY MEMOIZATION ──
  const COMPASS_DEGREE_HEADINGS = useMemo(() => [45, 90, 135, 180, 225, 270, 315], []);
  const COMPASS_CARDINAL_HEADINGS = useMemo(() => [
    { heading: 0, label: "N" },
    { heading: 90, label: "E" },
    { heading: 180, label: "S" },
    { heading: 270, label: "W" },
  ], []);

  const dfCompassGeometry = useMemo(() => {
    if (!showAssets || !showRangeOverlays || !showTriangulationOverlay || !directionFinderAssets) {
      return new Map();
    }
    const geomMap = new Map<string, {
      visibilityMode: "HIGH" | "MEDIUM" | "LOW";
      degreeLabels: { heading: number; label: string; pos: [number, number] }[];
      cardinalLabels: { heading: number; label: string; pos: [number, number] }[];
      majorTicks: [[number, number], [number, number]][];
      mediumTicks: [[number, number], [number, number]][];
      minorTicks: [[number, number], [number, number]][];
      northPointerPos: [number, number];
    }>();

    directionFinderAssets.forEach((asset) => {
      const radiusM = getAssetCircleRadiusMeters(asset);
      if (!radiusM || radiusM <= 0) return;
      const center: [number, number] = [asset.latitude, asset.longitude];

      // Determine actual rendered size in screen pixels based on current mapZoom
      const latRad = (asset.latitude * Math.PI) / 180;
      const metersPerPixel = (156543.033928 * Math.cos(latRad)) / Math.pow(2, mapZoom || 13);
      const radiusInPixels = radiusM / metersPerPixel;

      let visibilityMode: "HIGH" | "MEDIUM" | "LOW" = "HIGH";
      if (radiusInPixels < 35) {
        visibilityMode = "LOW";
      } else if (radiusInPixels < 75) {
        visibilityMode = "MEDIUM";
      }

      if (visibilityMode === "LOW") {
        geomMap.set(asset.id || asset.name || `${asset.latitude}-${asset.longitude}`, {
          visibilityMode,
          degreeLabels: [],
          cardinalLabels: [],
          majorTicks: [],
          mediumTicks: [],
          minorTicks: [],
          northPointerPos: [0, 0],
        });
        return;
      }

      // Filter intermediate degree labels in MEDIUM zoom mode
      const activeDegreeHeadings =
        visibilityMode === "MEDIUM"
          ? COMPASS_DEGREE_HEADINGS.filter((h) => h % 90 === 0)
          : COMPASS_DEGREE_HEADINGS;

      // Degree labels: 270° uses 0.66R; 0°/90°/180° use 0.71R; intermediate degrees stay at 0.81R to maintain clean consistent gap beneath/beside repositioned cardinal markers
      const degreeLabels = activeDegreeHeadings.map((heading) => {
        let offsetMultiplier = 0.81;
        if (heading === 270) {
          offsetMultiplier = 0.66;
        } else if (heading % 90 === 0) {
          offsetMultiplier = 0.71;
        }
        return {
          heading,
          label: `${heading}°`,
          pos: destinationPointFromBearing(center, heading, radiusM * offsetMultiplier),
        };
      });

      // Cardinal labels: N(0), E(90), S(180), W(270) moved inward slightly to 0.88R to avoid overlapping major tick marks
      const cardinalLabels = COMPASS_CARDINAL_HEADINGS.map(({ heading, label }) => ({
        heading,
        label,
        pos: destinationPointFromBearing(center, heading, radiusM * 0.88),
      }));

      // Tactical North Pointer above 0°
      const northPointerPos = destinationPointFromBearing(center, 0, radiusM * 1.05);

      // Tactical Compass Perimeter Ticks (Major: 45°, Medium: 15°, Minor: 5°)
      const majorTicks: [[number, number], [number, number]][] = [];
      const mediumTicks: [[number, number], [number, number]][] = [];
      const minorTicks: [[number, number], [number, number]][] = [];

      for (let deg = 0; deg < 360; deg += 5) {
        if (deg % 45 === 0) {
          const pStart = destinationPointFromBearing(center, deg, radiusM * 0.94);
          const pEnd = destinationPointFromBearing(center, deg, radiusM * 1.00);
          majorTicks.push([pStart, pEnd]);
        } else if (deg % 15 === 0) {
          const pStart = destinationPointFromBearing(center, deg, radiusM * 0.96);
          const pEnd = destinationPointFromBearing(center, deg, radiusM * 1.00);
          mediumTicks.push([pStart, pEnd]);
        } else {
          if (visibilityMode === "HIGH") {
            const pStart = destinationPointFromBearing(center, deg, radiusM * 0.975);
            const pEnd = destinationPointFromBearing(center, deg, radiusM * 1.00);
            minorTicks.push([pStart, pEnd]);
          }
        }
      }

      geomMap.set(asset.id || asset.name || `${asset.latitude}-${asset.longitude}`, {
        visibilityMode,
        degreeLabels,
        cardinalLabels,
        majorTicks,
        mediumTicks,
        minorTicks,
        northPointerPos,
      });
    });

    return geomMap;
  }, [showAssets, showRangeOverlays, showTriangulationOverlay, directionFinderAssets, COMPASS_DEGREE_HEADINGS, COMPASS_CARDINAL_HEADINGS, mapZoom]);

  const apuCompassGeometry = useMemo(() => {
    if (!showAssets || !showRangeOverlays || !apuAssets || apuAssets.length === 0) {
      return new Map();
    }
    const geomMap = new Map<string, {
      visibilityMode: "HIGH" | "MEDIUM" | "LOW";
      degreeLabels: { heading: number; label: string; pos: [number, number] }[];
      cardinalLabels: { heading: number; label: string; pos: [number, number] }[];
      majorTicks: [[number, number], [number, number]][];
      mediumTicks: [[number, number], [number, number]][];
      minorTicks: [[number, number], [number, number]][];
      northPointerPos: [number, number];
      radiusM: number;
    }>();

    apuAssets.forEach((asset) => {
      const radiusM = getAssetCircleRadiusMeters(asset) || 500;
      const center: [number, number] = [asset.latitude, asset.longitude];

      const latRad = (asset.latitude * Math.PI) / 180;
      const metersPerPixel = (156543.033928 * Math.cos(latRad)) / Math.pow(2, mapZoom || 13);
      const radiusInPixels = radiusM / metersPerPixel;

      let visibilityMode: "HIGH" | "MEDIUM" | "LOW" = "HIGH";
      if (radiusInPixels < 35) {
        visibilityMode = "LOW";
      } else if (radiusInPixels < 75) {
        visibilityMode = "MEDIUM";
      }

      if (visibilityMode === "LOW") {
        geomMap.set(asset.id || asset.name || `${asset.latitude}-${asset.longitude}`, {
          visibilityMode,
          degreeLabels: [],
          cardinalLabels: [],
          majorTicks: [],
          mediumTicks: [],
          minorTicks: [],
          northPointerPos: [0, 0],
          radiusM,
        });
        return;
      }

      const activeDegreeHeadings =
        visibilityMode === "MEDIUM"
          ? COMPASS_DEGREE_HEADINGS.filter((h) => h % 90 === 0)
          : COMPASS_DEGREE_HEADINGS;

      const degreeLabels = activeDegreeHeadings.map((heading) => {
        let offsetMultiplier = 0.81;
        if (heading === 270) {
          offsetMultiplier = 0.66;
        } else if (heading % 90 === 0) {
          offsetMultiplier = 0.71;
        }
        return {
          heading,
          label: `${heading}°`,
          pos: destinationPointFromBearing(center, heading, radiusM * offsetMultiplier),
        };
      });

      const cardinalLabels = COMPASS_CARDINAL_HEADINGS.map(({ heading, label }) => ({
        heading,
        label,
        pos: destinationPointFromBearing(center, heading, radiusM * 0.88),
      }));

      const northPointerPos = destinationPointFromBearing(center, 0, radiusM * 1.05);

      const majorTicks: [[number, number], [number, number]][] = [];
      const mediumTicks: [[number, number], [number, number]][] = [];
      const minorTicks: [[number, number], [number, number]][] = [];

      for (let deg = 0; deg < 360; deg += 5) {
        if (deg % 45 === 0) {
          const pStart = destinationPointFromBearing(center, deg, radiusM * 0.94);
          const pEnd = destinationPointFromBearing(center, deg, radiusM * 1.00);
          majorTicks.push([pStart, pEnd]);
        } else if (deg % 15 === 0) {
          const pStart = destinationPointFromBearing(center, deg, radiusM * 0.96);
          const pEnd = destinationPointFromBearing(center, deg, radiusM * 1.00);
          mediumTicks.push([pStart, pEnd]);
        } else {
          if (visibilityMode === "HIGH") {
            const pStart = destinationPointFromBearing(center, deg, radiusM * 0.975);
            const pEnd = destinationPointFromBearing(center, deg, radiusM * 1.00);
            minorTicks.push([pStart, pEnd]);
          }
        }
      }

      geomMap.set(asset.id || asset.name || `${asset.latitude}-${asset.longitude}`, {
        visibilityMode,
        degreeLabels,
        cardinalLabels,
        majorTicks,
        mediumTicks,
        minorTicks,
        northPointerPos,
        radiusM,
      });
    });

    return geomMap;
  }, [showAssets, showRangeOverlays, apuAssets, COMPASS_DEGREE_HEADINGS, COMPASS_CARDINAL_HEADINGS, mapZoom]);

  // Real-time APU Positioner angle tracking for the map compass needle
  // const [apuLiveAngle, setApuLiveAngle] = useState<number | null>(null);

  // useEffect(() => {
  //   if (!apuAssets || apuAssets.length === 0) return;
  //   let alive = true;
  //   let timer: number | undefined;

  //   const pollApu = async () => {
  //     try {
  //       const s = await apuApi.status();
  //       if (alive && s) {
  //         const rawAngle = typeof s.angle === "number" ? s.angle : (typeof s.target === "number" && s.moving ? s.target : null);
  //         if (rawAngle !== null) {
  //           setApuLiveAngle(((rawAngle % 360) + 360) % 360);
  //         }
  //       }
  //     } catch {
  //       // ignore background poll failure
  //     }
  //     if (alive) {
  //       timer = window.setTimeout(pollApu, 250);
  //     }
  //   };

  //   pollApu();
  //   return () => {
  //     alive = false;
  //     if (timer) window.clearTimeout(timer);
  //   };
  // }, [apuAssets]);

//     const [apuLiveAngles, setApuLiveAngles] = useState<
//   Record<string, number>
// >({});

// useEffect(() => {
//   if (!apuAssets?.length) return;

//   let alive = true;
//   let timer: ReturnType<typeof setTimeout> | undefined;

//   const pollApu = async () => {
//     try {
//       const results = await Promise.allSettled(
//         apuAssets.map(async (asset) => ({
//           apuId: asset.id,
//           status: await apuApi.status(asset.id),
//         })),
//       );

//       if (!alive) return;

//       setApuLiveAngles((previous) => {
//         const next = { ...previous };

//         for (const result of results) {
//           if (result.status !== "fulfilled") continue;

//           const { apuId, status } = result.value;

//           // Protect against a response for the wrong APU.
//           if (
//             status.apu_id != null &&
//             String(status.apu_id) !== String(apuId)
//           ) {
//             continue;
//           }

//           const angle = Number(status.angle);

//           if (
//             status.angle != null &&
//             Number.isFinite(angle)
//           ) {
//             next[apuId] = ((angle % 360) + 360) % 360;
//           }
//         }

//         return next;
//       });
//     } catch (error) {
//       console.error("Failed to poll APU status:", error);
//     } finally {
//       if (alive) {
//         timer = setTimeout(pollApu, 500);
//       }
//     }
//   };

//   void pollApu();

//   return () => {
//     alive = false;
//     if (timer !== undefined) clearTimeout(timer);
//   };
// }, [apuAssets]);

const [apuLiveAngles, setApuLiveAngles] = useState<
  Record<string, number>
>({});

// useEffect(() => {
//   if (!apuAssets?.length) return;

//   let alive = true;
//   let timer: ReturnType<typeof setTimeout> | undefined;

//   const pollApu = async () => {
//     try {
//       const results = await Promise.allSettled(
//         apuAssets.map(async (asset) => {
//           const apuId = String(asset.id);

//           const status = await apuApi.status(String(asset.id));

//           return { apuId, status };
//         }),
//       );

//       if (!alive) return;

//       setApuLiveAngles((previous) => {
//         const next = { ...previous };

//         for (const result of results) {
//           if (result.status !== "fulfilled") continue;

//           const { apuId, status } = result.value;

//           // Ignore responses associated with a different APU.
//           if (
//             status.apu_id != null &&
//             String(status.apu_id) !== apuId
//           ) {
//             continue;
//           }

//           // Do not overwrite a valid angle with null or undefined.
//           if (
//             status.angle === null ||
//             status.angle === undefined
//           ) {
//             continue;
//           }

//           const angle = Number(status.angle);

//           if (Number.isFinite(angle)) {
//             next[apuId] = ((angle % 360) + 360) % 360;
//           }
//         }

//         return next;
//       });
//     } catch (error) {
//       console.error("Failed to poll APU status:", error);
//     } finally {
//       if (alive) {
//         timer = setTimeout(pollApu, 500);
//       }
//     }
//   };

//   void pollApu();

//   return () => {
//     alive = false;

//     if (timer !== undefined) {
//       clearTimeout(timer);
//     }
//   };
// }, [apuAssets]);

useEffect(() => {
  if (!apuAssets?.length) return;

  const disconnectors: Array<() => void> = [];
  let alive = true;

  for (const asset of apuAssets) {
    const apuId = String(asset.id);

    if (!apuId || apuId === "undefined") continue;

    const disconnect = apuApi.connectStatusWebSocket(
      apuId,
      (status) => {
        if (!alive) return;

        // Ignore a status belonging to another APU.
        if (
          status.apu_id != null &&
          String(status.apu_id) !== apuId
        ) {
          return;
        }

        // Preserve the previous angle if no valid angle arrives.
        if (
          status.angle === null ||
          status.angle === undefined
        ) {
          return;
        }

        const angle = Number(status.angle);

        if (!Number.isFinite(angle)) return;

        const normalizedAngle = ((angle % 360) + 360) % 360;

        setApuLiveAngles((previous) => ({
          ...previous,
          [apuId]: normalizedAngle,
        }));
      },
      (connected) => {
        if (!alive) return;

        console.log(
          `APU ${apuId} WebSocket:`,
          connected ? "connected" : "disconnected",
        );
      },
      (error) => {
        if (alive) {
          console.error(`APU ${apuId} status error:`, error);
        }
      },
    );

    disconnectors.push(disconnect);
  }

  return () => {
    alive = false;
    disconnectors.forEach((disconnect) => disconnect());
  };
}, [apuAssets]);

  // ── APU field of view ───────────────────────────────────────────────────────────────
  // An APU's FOV (Admin > Assets > APU) is the width of the wedge drawn on the map,
  // centred on where the antenna points. null = full circle (no FOV set, or 360).
  const apuFovDegOf = (asset: { fov_deg?: number | null }): number | null => {
    const fov = Number(asset.fov_deg);
    return Number.isFinite(fov) && fov > 0 && fov < 360 ? fov : null;
  };

  // Where an APU points: its live angle, else its configured bearing, else north.
  const apuAntennaBearingOf = (asset: { id?: string | null; bearing_deg?: number | null }): number => {
    const live = asset.id ? apuLiveAngles[asset.id] : undefined;
    if (typeof live === "number") return live;
    if (typeof asset.bearing_deg === "number" && Number.isFinite(asset.bearing_deg)) {
      return ((asset.bearing_deg % 360) + 360) % 360;
    }
    return 0;
  };

  // Smallest angle between two compass headings (0..180).
  const angularDiffDeg = (a: number, b: number): number => {
    const d = Math.abs((((a - b) % 360) + 540) % 360 - 180);
    return d;
  };

  // Perimeter ticks for an APU wedge: same look as the full compass, only inside the FOV.
  const buildApuFovTicks = (
    center: [number, number],
    radiusM: number,
    visibilityMode: "HIGH" | "MEDIUM" | "LOW",
    inFov: (heading: number) => boolean,
  ) => {
    const major: [[number, number], [number, number]][] = [];
    const medium: [[number, number], [number, number]][] = [];
    const minor: [[number, number], [number, number]][] = [];
    for (let deg = 0; deg < 360; deg += 5) {
      if (!inFov(deg)) continue;
      if (deg % 45 === 0) {
        major.push([destinationPointFromBearing(center, deg, radiusM * 0.94), destinationPointFromBearing(center, deg, radiusM)]);
      } else if (deg % 15 === 0) {
        medium.push([destinationPointFromBearing(center, deg, radiusM * 0.96), destinationPointFromBearing(center, deg, radiusM)]);
      } else if (visibilityMode === "HIGH") {
        minor.push([destinationPointFromBearing(center, deg, radiusM * 0.975), destinationPointFromBearing(center, deg, radiusM)]);
      }
    }
    return { major, medium, minor };
  };

  // console.log("STATIONS:", stations);
  // Merged fullscreen: native browser FS state OR external isFullscreen prop
  const fullscreen = isFs || isFullscreen;

  return (
    <div
      ref={containerRef}
      style={
        fullscreen
          ? {
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            height: "100vh",
            width: "100vw",
            background: "#0f172a",
            overflow: "hidden",
          }
          : {
            position: "relative",
            height: mapHeight,
            width: "100%",
            borderRadius: "12px",
            overflow: "hidden",
            border: "1px solid rgba(56, 189, 248, 0.3)",
            boxShadow: "0 8px 32px rgba(0, 0, 0, 0.4)",
            ["--jammer-popup-alpha" as string]: jammerPopupAlpha,
          }
      }
    >
      <MapContainer
        className={mapDarkFilterClass}
        center={safeInitialCenter}
        zoom={initialMapZoom ?? 10}
        zoomControl={false}
        dragging={true}
        scrollWheelZoom={true}
        doubleClickZoom={true}
        touchZoom={true}
        zoomSnap={0}
        zoomDelta={0.5}
        wheelPxPerZoomLevel={120}
        wheelDebounceTime={15}
        bounceAtZoomLimits={false}
        style={{ height: "100%", width: "100%" }}
      >

        <MapLocationClickHandler
          setLatitude={filterProps?.setLatitude}
          setLongitude={filterProps?.setLongitude}
          setRadius={filterProps?.setRadius}
          filterProps={filterProps}
        />

        <AutoPositionActiveAssets assets={visibleAssets} disabled={hasSavedView || disableAutoCenter} />
        <MapFlyTo location={focusLocation} />

        <RFHeatmap
          points={showTriangulationOverlay ? lobHeat.points : []}
          radiusMeters={lobHeat.radiusM}
        />
        <MapCenterController
          center={mapCenter}
          onZoomChange={setMapZoom}
          shouldFollowCenter={!hasSavedView && !disableAutoCenter}
          focusLocation={focusLocation}
          resetCounter={resetCounter}
        />
        <MapResetController
          center={mapCenter}
          fitPoints={resetFitPoints}
          savedView={disableSavedView ? null : savedView}
          resetCounter={resetCounter}
        />
        <MapResizeController />
        {!disableDataLayers && <MapPopupLayer />}
        <MousePositionTracker onPositionChange={setMousePosition} />
        <MapViewportTracker onViewChange={setCurrentView} />
        <AttributionPrefixController />
        <MapRefCapture mapRef={mapRef} />
        {!externalDrawing && <DrawMeasureControl
          polygonColor={polygonColor}
          polylineColor={polylineColor}
          circleColor={circleColor}
          showNodeLabels={showNodeLabels}
          onActiveShapeChange={handleActiveShapeChange}
          onDrawControlReady={handleDrawControlReady}
        />}
        <ScaleControl position="bottomleft" />

        {/* Always available beneath tiles, including during network timeouts
            and outside the coverage of a local dataset. */}
        <TileLayer
          url={OFFLINE_GRID_TILE_DATA_URI}
          maxZoom={22}
          zIndex={0}
        />
        {selectedBaseMap.requiresQuadKey ? (
          <BingTileLayer
            key={`${selectedBaseMap.id}-${mode}`}
            option={selectedBaseMap}
            url={selectedBaseMapUrl}
            className={selectedBaseMapClassName}
            onTileError={handleBaseMapTileError}
            onTileLoad={handleBaseMapTileLoad}
          />
        ) : (
          <TileLayer
            key={`${selectedBaseMap.id}-${mode}`}
            attribution={selectedBaseMap.attribution}
            url={selectedBaseMapUrl}
            referrerPolicy="strict-origin-when-cross-origin"
            subdomains={selectedBaseMap.subdomains}
            maxZoom={selectedBaseMap.maxZoom}
            minZoom={selectedBaseMap.id === 'offline-local' ? offlineMapConfig?.min_zoom : undefined}
            tms={selectedBaseMap.id === 'offline-local' && offlineMapConfig?.tms}
            className={selectedBaseMapClassName}
            eventHandlers={{
              tileerror: handleBaseMapTileError,
              tileload: handleBaseMapTileLoad,
            }}
          />

          // <DFLines stations={stations} systemIds={systemIds} />
        )}

        {/* <DFLines stations={stations} systemIds={systemIds} triangulation={triangulationData} /> */}
        {/* <DFLines
  stations={stations}
  systemIds={systemIds}
  triangulation={showTriangulationOverlay ? triangulationData : null}
/> */}

        <DFLines
          stations={visibleStations}
          systemIds={systemIds}
          triangulation={visibleTriangulationData}
          showOverlay={showTriangulationOverlay}
        />

        {showAssets &&
          visibleAssets.map((asset) => {
            // CRITICAL FIX
            if (!Number.isFinite(asset.latitude) || !Number.isFinite(asset.longitude)) {
              // console.warn("❌ Skipping invalid asset:", asset);
              return null;
            }

            const assetTypeKey = (asset.type ?? "UNKNOWN").trim().toUpperCase();
            const jammerLifecycleState =
              jammerLifecycleByAssetId[asset.id] ?? "ACTIVE_SERVICE";
            const isJammer = assetTypeKey === "JAMMER";
            const isApu = assetTypeKey === "APU" || assetTypeKey.includes("APU") || assetTypeKey.includes("POSITIONER");
            const isJamming = jammerLifecycleState.toUpperCase() === "JAMMING";
            const actionPending = jammerActionInProgressId === asset.id;
            const markerStatus =
              isJammer && isJamming ? "JAMMING" : asset.status;

            const baseAssetSettings = getAssetTypeSettings(asset.type);
            const overrideColor = assetIconColorOverrides[assetTypeKey];

            const assetSettings = {
              ...baseAssetSettings,
              markerColor:
                // asset.marker_color ?? overrideColor ??
                // overrideColor ??
                asset.color ??
                (assetTypeKey === "DIRECTION_FINDER"
                  ? dfRangeColor
                  // : baseAssetSettings.markerColor),
                  : DEFAULT_ASSET_COLOR),
            } as AssetTypeSettings;

            const jammerControl =
              jammerControlByAssetId[asset.id] ??
              DEFAULT_JAMMER_POPUP_CONTROL_STATE;

            return (
              <Fragment key={asset.id}>
                <Marker
                  key={asset.id}
                  position={[asset.latitude, asset.longitude]}
                  icon={buildAssetIcon(assetSettings, markerStatus, mapZoom, asset.type, asset.bearing_deg ?? undefined, asset.icon)}
                  zIndexOffset={highlightedAssetId === asset.id ? 1000 : 0}
                >

                  <Popup
                    className={
                      isApu
                        ? "apu-control-popup"
                        : isJammer
                          ? "jammer-flash-popup"
                          : undefined
                    }
                    maxWidth={isApu ? 550 : isJammer ? 320 : 300}
                    minWidth={isApu ? 320 : isJammer ? 280 : 200}
                  >

                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => e.stopPropagation()}

                      style={{
                        minWidth: isApu ? 320 : isJammer ? 280 : 200,
                        width: "100%",
                        maxWidth: isApu ? "100%" : undefined,
                        boxSizing: "border-box",

                        // Fixed premium dark theme
                        color: "#EAF2FF",
                        fontFamily: "'Inter', 'Segoe UI', sans-serif",
                        background:
                          "linear-gradient(145deg, #101C30 0%, #091321 55%, #070F1C 100%)",

                        padding: isApu ? "12px" : "12px",
                        borderRadius: "4px",

                        // Sharp, defined cyan edge
                        border: "1px solid rgba(56, 189, 248, 0.55)",
                        outline: "1px solid rgba(255, 255, 255, 0.035)",
                        outlineOffset: "-4px",

                        // Premium depth without excessive glow
                        boxShadow:
                          "0 14px 32px rgba(0, 0, 0, 0.55), " +
                          "0 0 0 1px rgba(0, 0, 0, 0.45), " +
                          "inset 0 1px 0 rgba(255, 255, 255, 0.07), " +
                          "inset 0 -1px 0 rgba(0, 0, 0, 0.35)",

                        // Keep the text independent of app theme variables
                        WebkitFontSmoothing: "antialiased",
                      }}
                    >
                      {/* Header Section */}
                      <div
                        style={{
                          marginBottom: "10px",
                          borderBottom: "1px solid rgba(56, 189, 248, 0.3)",
                          paddingBottom: "8px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <div style={{ display: "flex", flexDirection: "column" }}>
                          <strong
                            style={{
                              color: "#38BDF8",
                              fontSize: "14px",
                              letterSpacing: "0.5px",
                              textTransform: "uppercase",
                              fontFamily: "'Rajdhani', 'Inter', monospace",
                              fontWeight: 800,
                            }}
                          >
                            {asset.name}
                          </strong>

                          {isApu && (
                            <span
                              style={{
                                fontSize: "10px",
                                color: "#94A3B8",
                                fontWeight: 600,
                                marginTop: "3px",
                              }}
                            >
                              Antenna Positioner Control
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Metadata Grid */}
                      <div style={{ display: "grid", gap: "6px" }}>
                        {/* Type */}
                        <div
                          style={{
                            fontSize: "12px",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: "12px",
                            lineHeight: 1.5,
                          }}
                        >
                          <span style={{ color: "#94A3B8", flexShrink: 0 }}>Type:</span>
                          <span
                            style={{
                              color: "#E2E8F0",
                              fontWeight: 500,
                              textAlign: "right",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {asset.type ?? "UNKNOWN"}
                          </span>
                        </div>

                        {/* Status */}
                        <div
                          style={{
                            fontSize: "12px",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "12px",
                            lineHeight: 1.5,
                          }}
                        >
                          <span style={{ color: "#94A3B8", flexShrink: 0 }}>Status:</span>

                          <span
                            style={{
                              color: asset.status === "ACTIVE" ? "#00FF9C" : "#FF6B6B",
                              fontWeight: "bold",
                              fontSize: "11px",
                              background:
                                asset.status === "ACTIVE"
                                  ? "rgba(0, 255, 156, 0.1)"
                                  : "rgba(255, 59, 59, 0.12)",
                              border:
                                asset.status === "ACTIVE"
                                  ? "1px solid rgba(0, 255, 156, 0.25)"
                                  : "1px solid rgba(255, 59, 59, 0.25)",
                              padding: "2px 7px",
                              borderRadius: "10px",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "5px",
                              textAlign: "right",
                            }}
                          >
                            <span
                              style={{
                                width: "5px",
                                height: "5px",
                                flexShrink: 0,
                                borderRadius: "50%",
                                background:
                                  asset.status === "ACTIVE" ? "#00FF9C" : "#FF3B3B",
                              }}
                            />
                            {asset.status === "ACTIVE"
                              ? "ACTIVE (ONLINE)"
                              : "INACTIVE (OFFLINE)"}
                          </span>
                        </div>

                        {/* Profile */}
                        <div
                          style={{
                            fontSize: "12px",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: "12px",
                            lineHeight: 1.5,
                          }}
                        >
                          <span style={{ color: "#94A3B8", flexShrink: 0 }}>Profile:</span>
                          <span
                            style={{
                              color: "#E2E8F0",
                              fontWeight: 500,
                              textAlign: "right",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {assetSettings.label}
                          </span>
                        </div>

                        {/* Latitude */}
                        <div
                          style={{
                            fontSize: "12px",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: "12px",
                            lineHeight: 1.5,
                          }}
                        >
                          <span style={{ color: "#94A3B8", flexShrink: 0 }}>Lat:</span>
                          <span style={{ color: "#E2E8F0", textAlign: "right" }}>
                            {asset.latitude?.toFixed(6) ?? "—"}
                          </span>
                        </div>

                        {/* Longitude */}
                        <div
                          style={{
                            fontSize: "12px",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: "12px",
                            lineHeight: 1.5,
                          }}
                        >
                          <span style={{ color: "#94A3B8", flexShrink: 0 }}>Lon:</span>
                          <span style={{ color: "#E2E8F0", textAlign: "right" }}>
                            {asset.longitude?.toFixed(6) ?? "—"}
                          </span>
                        </div>

                        <div style={{ fontSize: "12px", display: "flex", justifyContent: "space-between" }}>
                          <span style={{ color: "#94a3b8" }}>FOV:</span>
                          <span style={{ color: "#e2e8f0" }}>{asset.fov_deg != null ? `${asset.fov_deg}°` : "—"}</span>
                        </div>

                        {asset.type === "RADAR" && (
                          <>
                            <div style={{ fontSize: "12px", display: "flex", justifyContent: "space-between" }}>
                              <span style={{ color: "#94a3b8" }}>TCP Connection:</span>
                              <span style={{
                                fontWeight: 700,
                                color: asset.connection_status === "CONNECTED" ? "#4ade80" : asset.connection_status === "RECONNECTING" ? "#facc15" : "#f87171",
                              }}>
                                {asset.connection_status || "DISCONNECTED"}
                              </span>
                            </div>
                            <div style={{ fontSize: "12px", display: "flex", justifyContent: "space-between" }}>
                              <span style={{ color: "#94a3b8" }}>IP:Port:</span>
                              <span style={{ color: "#e2e8f0", fontFamily: "monospace" }}>
                                {asset.ip_address || "0.0.0.0"}:{asset.tcp_port ?? "—"}
                              </span>
                            </div>
                            <div style={{ fontSize: "12px", display: "flex", justifyContent: "space-between" }}>
                              <span style={{ color: "#94a3b8" }}>Circle Range:</span>
                              <span style={{ color: "#00e5ff", fontWeight: 700 }}>
                                {asset.circle_range_km ? `${asset.circle_range_km} km` : asset.range_m ? `${asset.range_m / 1000} km` : "—"}
                              </span>
                            </div>
                            <div style={{ fontSize: "12px", display: "flex", justifyContent: "space-between" }}>
                              <span style={{ color: "#94a3b8" }}>Bearing / FOV:</span>
                              <span style={{ color: "#e2e8f0" }}>
                                {asset.bearing_deg != null ? `${asset.bearing_deg}°` : "0°"} / {asset.fov_deg != null ? `${asset.fov_deg}°` : "360°"}
                              </span>
                            </div>
                          </>
                        )}

                        {/* Created */}
                        <div
                          style={{
                            fontSize: "12px",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: "12px",
                            lineHeight: 1.5,
                          }}
                        >
                          <span style={{ color: "#94A3B8", flexShrink: 0 }}>Created:</span>
                          <span
                            style={{
                              color: "#E2E8F0",
                              textAlign: "right",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {asset.created_at
                              ? new Date(asset.created_at).toLocaleString()
                              : "—"}
                          </span>
                        </div>

                        {/* Jammer State */}
                        {isJammer && (
                          <div
                            style={{
                              fontSize: "11px",
                              fontWeight: "bold",
                              marginTop: "4px",
                              color: isJamming ? "#F87171" : "#38BDF8",
                              display: "flex",
                              alignItems: "center",
                              gap: "4px",
                            }}
                          >
                            <span
                              style={{
                                width: "6px",
                                height: "6px",
                                flexShrink: 0,
                                borderRadius: "50%",
                                background: isJamming ? "#F87171" : "#38BDF8",
                                boxShadow: isJamming ? "0 0 8px #EF4444" : "none",
                              }}
                            />
                            State: {jammerLifecycleState}
                          </div>
                        )}
                      </div>

                      {/* Manual Antenna Positioner Control */}
                      {/* Existing controller behavior is preserved */}
                      {isApu && (
                        <div
                          style={{
                            position: "relative",
                            isolation: "isolate",
                            marginTop: "8px",
                            width: "100%",
                            maxWidth: "100%",
                            minWidth: 0,
                            boxSizing: "border-box",
                            padding: "10px",
                            borderRadius: "8px",
                            overflow: "hidden",
                            background:
                              "linear-gradient(145deg, rgba(17, 34, 56, 0.97), rgba(6, 15, 29, 0.97))",
                            border: "1px solid rgba(0, 229, 255, 0.48)",
                            boxShadow:
                              "0 10px 28px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255,255,255,0.13), inset 0 0 0 1px rgba(0,229,255,0.05)",
                            backdropFilter: "blur(20px) saturate(155%)",
                            WebkitBackdropFilter: "blur(20px) saturate(155%)",
                            color: "#F1F7FF",
                          }}
                        >
                          {/* Cyan / mint top accent */}
                          <div
                            aria-hidden="true"
                            style={{
                              position: "absolute",
                              top: 0,
                              left: "8%",
                              right: "8%",
                              height: "2px",
                              background:
                                "linear-gradient(90deg, transparent, #00E5FF, #35FFB5, #00E5FF, transparent)",
                              boxShadow: "0 0 10px rgba(0, 229, 255, 0.38)",
                              pointerEvents: "none",
                            }}
                          />

                          {/* Glossy surface reflection */}
                          <div
                            aria-hidden="true"
                            style={{
                              position: "absolute",
                              inset: 0,
                              background:
                                "linear-gradient(130deg, rgba(255,255,255,0.075), transparent 34%, rgba(0,229,255,0.035) 75%, transparent)",
                              pointerEvents: "none",
                            }}
                          />

      {/* APU Controller */}
      <div className="apu-glass-panel">
        {/* <AntennaPositionerControl
          asset={asset}
          compact
          showDial={false}
          onAzimuthChange={(az) => setApuLiveAngle(az)}
        />
      </div> */}

      <AntennaPositionerControl
        asset={asset}
        compact
        showDial={false}
        onAzimuthChange={(az) => {
          setApuLiveAngles((previous) => ({
            ...previous,
            [asset.id]: az,
          }));
        }}
      />
    </div>
    </div>
  )}

                      {/* Jammer Controls */}
                      {isJammer && onJammerToggle && (
                        <div
                          style={{
                            marginTop: "12px",
                            display: "grid",
                            gap: "10px",
                            borderTop: "1px solid rgba(56, 189, 248, 0.2)",
                            paddingTop: "12px",
                          }}
                        >
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "1fr 1fr",
                              gap: "8px",
                            }}
                          >
                            {/* Module */}
                            <label
                              style={{
                                display: "grid",
                                gap: "4px",
                                fontSize: "10px",
                                color: "#94A3B8",
                                textTransform: "uppercase",
                              }}
                            >
                              Module
                              <select
                                style={{
                                  background: "#1E293B",
                                  color: "#F8FAFC",
                                  border: "1px solid #334155",
                                  borderRadius: "4px",
                                  padding: "4px",
                                  cursor: "pointer",
                                  fontSize: "11px",
                                }}
                                value={jammerControl.moduleId}
                                onChange={(event) =>
                                  setJammerControlField(
                                    asset.id,
                                    "moduleId",
                                    event.target.value,
                                  )
                                }
                                disabled={actionPending}
                              >
                                {MODULE_ID_OPTIONS.map((moduleId) => (
                                  <option key={moduleId} value={moduleId}>
                                    {moduleId}
                                  </option>
                                ))}
                              </select>
                            </label>

                            {/* Frequency */}
                            <label
                              style={{
                                display: "grid",
                                gap: "4px",
                                fontSize: "10px",
                                color: "#94A3B8",
                                textTransform: "uppercase",
                              }}
                            >
                              Freq (MHz)
                              <input
                                style={{
                                  background: "#1E293B",
                                  color: "#F8FAFC",
                                  border: "1px solid #334155",
                                  borderRadius: "4px",
                                  padding: "4px",
                                  fontSize: "11px",
                                }}
                                type="number"
                                step="0.1"
                                value={jammerControl.frequency}
                                onChange={(event) =>
                                  setJammerControlField(
                                    asset.id,
                                    "frequency",
                                    event.target.value,
                                  )
                                }
                                disabled={actionPending}
                              />
                            </label>
                          </div>

                          {/* Jamming Code */}
                          <label
                            style={{
                              display: "grid",
                              gap: "4px",
                              fontSize: "10px",
                              color: "#94A3B8",
                              textTransform: "uppercase",
                            }}
                          >
                            Jamming Code
                            <select
                              style={{
                                background: "#1E293B",
                                color: "#F8FAFC",
                                border: "1px solid #334155",
                                borderRadius: "4px",
                                padding: "4px",
                                cursor: "pointer",
                                fontSize: "11px",
                              }}
                              value={jammerControl.jammingCode}
                              onChange={(event) =>
                                setJammerControlField(
                                  asset.id,
                                  "jammingCode",
                                  event.target.value,
                                )
                              }
                              disabled={actionPending}
                            >
                              {JAMMING_CODE_OPTIONS.map((option) => (
                                <option key={option.code} value={String(option.code)}>
                                  {option.code} - {option.name}
                                </option>
                              ))}
                            </select>
                          </label>

                          {/* Start / Stop Jammer */}
                          <button
                            type="button"
                            onClick={() => {
                              if (isJamming) {
                                onJammerToggle(asset.id, "stop");
                                return;
                              }

                              const parsedFrequency = jammerControl.frequency.trim()
                                ? Number(jammerControl.frequency)
                                : undefined;

                              onJammerToggle(asset.id, "start", {
                                moduleId: Number(jammerControl.moduleId),
                                jammingCode: Number(jammerControl.jammingCode),
                                frequency: Number.isFinite(parsedFrequency as number)
                                  ? parsedFrequency
                                  : undefined,
                                gain: Number(jammerControl.gain),
                              });
                            }}
                            disabled={actionPending}
                            style={{
                              marginTop: "4px",
                              padding: "8px",
                              borderRadius: "4px",
                              border: "none",
                              background: isJamming
                                ? "linear-gradient(to right, #EF4444, #B91C1C)"
                                : "linear-gradient(to right, #0EA5E9, #2563EB)",
                              color: "#FFFFFF",
                              fontWeight: "bold",
                              fontSize: "11px",
                              cursor: actionPending ? "not-allowed" : "pointer",
                              transition: "all 0.2s ease",
                              boxShadow: isJamming
                                ? "0 4px 12px rgba(239, 68, 68, 0.3)"
                                : "0 4px 12px rgba(14, 165, 233, 0.3)",
                              textTransform: "uppercase",
                              letterSpacing: "0.5px",
                            }}
                          >
                            {actionPending
                              ? "SYNCING..."
                              : isJamming
                                ? "STOP JAMMING"
                                : "START JAMMING"}
                          </button>
                        </div>
                      )}
                    </div>

                  </Popup>
                </Marker>

                {highlightedAssetId === asset.id && (
                  <Circle
                    key={`highlight-${asset.id}`}
                    center={[asset.latitude, asset.longitude]}
                    radius={200}
                    pathOptions={{
                      color: "#f59e0b",
                      fillColor: "#f59e0b",
                      fillOpacity: 0.15,
                      weight: 3,
                      dashArray: "6 4",
                      opacity: blinkOn ? 1 : 0.4,
                    }}
                  />
                )}
              </Fragment>
            );
          })}

        {/* Shapes & Overlays */}

        {/* ── RADAR coverage rings ─────────────────────────────────────── */}
        {showAssets &&
          showRangeOverlays &&
          visibleAssets
            .filter((asset) => (asset.type ?? "").trim().toUpperCase() === "RADAR")
            .map((asset) => {
              const radiusM = getAssetCircleRadiusMeters(asset);
              if (!radiusM) return null;
              const center: [number, number] = [asset.latitude, asset.longitude];
              const radarColor = "#00e5ff";
              return (
                <Fragment key={`radar-overlay-${asset.id}`}>
                  {/* Outer coverage boundary */}
                  <Circle
                    center={center}
                    radius={radiusM}
                    pathOptions={{
                      color: radarColor,
                      weight: 2,
                      dashArray: "6 4",
                      fillColor: radarColor,
                      fillOpacity: 0.04,
                      opacity: blinkOn ? 0.9 : 0.55,
                    }}
                  />
                  {/* Inner defence ring 1 — 66% */}
                  <Circle
                    center={center}
                    radius={radiusM * 0.66}
                    pathOptions={{
                      color: radarColor,
                      weight: 1,
                      dashArray: "4 6",
                      fillOpacity: 0,
                      opacity: 0.35,
                    }}
                  />
                  {/* Inner defence ring 2 — 33% */}
                  <Circle
                    center={center}
                    radius={radiusM * 0.33}
                    pathOptions={{
                      color: radarColor,
                      weight: 1,
                      dashArray: "3 7",
                      fillOpacity: 0,
                      opacity: 0.25,
                    }}
                  />

                  {/* FOV Sector polygon if FOV < 360 */}
                  {asset.bearing_deg !== null &&
                    asset.bearing_deg !== undefined &&
                    asset.fov_deg !== null &&
                    asset.fov_deg !== undefined &&
                    Number(asset.fov_deg) > 0 &&
                    Number(asset.fov_deg) < 360 && (() => {
                      const bearing = Number(asset.bearing_deg);
                      const fov = Number(asset.fov_deg);
                      const halfFov = fov / 2;
                      const steps = 32;
                      const sectorPoints: [number, number][] = [center];
                      for (let i = 0; i <= steps; i++) {
                        const stepBearing = (bearing - halfFov + (fov * i) / steps + 360) % 360;
                        sectorPoints.push(destinationPointFromBearing(center, stepBearing, radiusM));
                      }
                      sectorPoints.push(center);
                      return (
                        <Polygon
                          positions={sectorPoints}
                          pathOptions={{
                            color: radarColor,
                            weight: 1.5,
                            fillColor: radarColor,
                            fillOpacity: 0.12,
                            dashArray: "4 3",
                          }}
                        />
                      );
                    })()}
                </Fragment>
              );
            })}

        {showAssets &&
          showRangeOverlays &&
          directionFinderAssets.map((asset) => {
            const radiusM = getAssetCircleRadiusMeters(asset);
            const compassGeom = dfCompassGeometry.get(asset.id || asset.name || `${asset.latitude}-${asset.longitude}`);
            const isTacticalCompass = showTriangulationOverlay && compassGeom && compassGeom.visibilityMode !== "LOW";
            const isLightMode = mode === "light";
            const tacticalFillColor = isLightMode ? "#1e40af" : "#000000";
            const tacticalFillOpacity = isLightMode ? 0.26 : 0.30;
            return radiusM ? (
              <Circle
                key={`df-circle-${asset.id}`}
                center={[asset.latitude, asset.longitude]}
                radius={radiusM}
                pathOptions={{
                  color: dfRangeColor,
                  weight: 2,
                  fillColor: isTacticalCompass ? tacticalFillColor : dfRangeColor,
                  fillOpacity: isTacticalCompass ? tacticalFillOpacity : 0.08,
                }}
              />
            ) : null;
          })}

        {/* ── APU Compass Outer Range Circles ── */}
        {showAssets &&
          showRangeOverlays &&
          apuAssets.map((asset) => {
            const compassGeom = apuCompassGeometry.get(asset.id || asset.name || `${asset.latitude}-${asset.longitude}`);
            const radiusM = compassGeom?.radiusM || getAssetCircleRadiusMeters(asset) || 500;
            const isLightMode = mode === "light";

            // FOV set (below 360): draw a wedge that follows where the APU points,
            // instead of the full circle.
            const apuFov = apuFovDegOf(asset);
            if (apuFov !== null) {
              const apuCenter: [number, number] = [asset.latitude, asset.longitude];
              const pointing = apuAntennaBearingOf(asset);
              const steps = Math.max(12, Math.ceil(apuFov / 3));
              const wedge: [number, number][] = [apuCenter];
              for (let i = 0; i <= steps; i++) {
                const b = (pointing - apuFov / 2 + (apuFov * i) / steps + 360) % 360;
                wedge.push(destinationPointFromBearing(apuCenter, b, radiusM));
              }
              wedge.push(apuCenter);
              return (
                <Polygon
                  key={`apu-fov-wedge-${asset.id}`}
                  positions={wedge}
                  pathOptions={{
                    color: isLightMode ? "#080808" : "#050000b7",
                    weight: 3.5,
                    opacity: 1,
                    fillColor: isLightMode ? "#818181b4" : "#202727",
                    fillOpacity: isLightMode ? 0.26 : 0.42,
                    lineCap: "round",
                    lineJoin: "round",
                  }}
                />
              );
            }

            return (
              // <Circle
              //   key={`apu-compass-circle-${asset.id}`}
              //   center={[asset.latitude, asset.longitude]}
              //   radius={radiusM}
              //   pathOptions={{
              //     color: "#00030394",
              //     weight: 2,
              //     fillColor: isLightMode ? "#0284c7" : "#000000",
              //     fillOpacity: isLightMode ? 0.22 : 0.28,
              //   }}
              // />
              <Circle
                key={`apu-compass-circle-${asset.id}`}
                center={[asset.latitude, asset.longitude]}
                radius={radiusM}
                pathOptions={{
                  color: isLightMode ? "#080808" : "#050000b7",
                  weight: 3.5,
                  opacity: 1,
                  fillColor: isLightMode ? "#818181b4" : "#202727",
                  fillOpacity: isLightMode ? 0.26 : 0.42,
                  lineCap: "round",
                  lineJoin: "round",
                }}
              />


            );
          })}

        {showAssets &&
          showRangeOverlays &&
          activeJammerAssetsWithRange.map(({ asset, radiusM }) => (
            <Circle
              key={`jammer-range-${asset.id}`}
              center={[asset.latitude, asset.longitude]}
              radius={radiusM}
              pathOptions={{
                color: jammerRangeColor,
                weight: 3,
                dashArray: "8 5",
                fillColor: jammerRangeColor,
                fillOpacity: 0.05,
                opacity: blinkOn ? 0.95 : 0.6,
              }}
            />
          ))}

        {showAssets &&
          showRangeOverlays &&
          activeJammerAssetsWithRange.flatMap(({ asset, radiusM }) =>
            Array.from({ length: JAMMER_SIGNAL_RING_COUNT }, (_, ringIndex) => (
              <Circle
                key={`jammer-inner-${asset.id}-${ringIndex}`}
                center={[asset.latitude, asset.longitude]}
                radius={
                  ((ringIndex + 1) / (JAMMER_SIGNAL_RING_COUNT + 1)) * radiusM
                }
                pathOptions={{
                  color: jammerRangeColor,
                  weight: blinkOn
                    ? ringIndex % 2 === 0
                      ? 2.2
                      : 1.4
                    : ringIndex % 2 === 0
                      ? 1.4
                      : 2.2,
                  opacity: blinkOn ? 0.7 : 0.2,
                  dashArray: "6 6",
                  fillOpacity: 0,
                }}
              />
            )),
          )}

        {/* {showAlerts &&
          alertMarkers.map((alert) => (
            <CircleMarker
              key={`alert-${alert.id}`}
              center={[alert.latitude as number, alert.longitude as number]}
              radius={
                String(alert.status).toUpperCase() === "NEW"
                  ? blinkOn
                    ? 12
                    : 6
                  : 8
              }
              pathOptions={{
                color:
                  String(alert.status).toUpperCase() === "NEW"
                    ? "#ef4444"
                    : "#f59e0b",
                fillOpacity: 0.6,
              }}
            />
          ))} */}

        <Pane name="alerts-pane" style={{ zIndex: 650 }}>
          {/* {showAlerts &&
    alertMarkers.map((alert) => {
      const status = String(alert.status ?? "").toUpperCase();
      const severity = String(alert.severity ?? "").toUpperCase();

      const severityColor =
        severity === "CRITICAL"
          ? "#ef4444"
          : severity === "HIGH"
          ? "#f97316"
          : severity === "MEDIUM"
          ? "#f59e0b"
          : severity === "LOW"
          ? "#84cc16"
          : "#94a3b8";

      const isNew = status === "NEW";
      const radius = isNew ? (blinkOn ? 13 : 7) : 8;

      return (
        <CircleMarker
          key={`alert-${alert.id}`}
          pane="alerts-pane"
          center={[
            Number(alert.latitude),
            Number(alert.longitude),
          ]}
          radius={radius}
          interactive={true}
          bubblingMouseEvents={false}
          pathOptions={{
            color: severityColor,
            fillColor: severityColor,
            fillOpacity: isNew ? 0.75 : 0.5,
            weight: isNew ? 2.5 : 1.5,
          }}
          eventHandlers={{
            click: (e) => {
              console.log("CLICKED", alert.id);

              e.originalEvent.stopPropagation();

              setHighlightedAssetId(
                alert.asset_id ?? null
              );

              e.target.openPopup();
            },
          }}
        >
          <Popup
            autoClose={false}
            closeOnClick={false}
          >
            <div
              style={{
                minWidth: 220,
                color: "#f8fafc",
                background:
                  "rgba(15,23,42,0.96)",
                padding: "12px",
                borderRadius: "10px",
              }}
            >
              <div
                style={{
                  fontWeight: 700,
                  color: severityColor,
                  marginBottom: 10,
                }}
              >
                {alert.alert_name ?? "ALERT"}
              </div>

              <div>
                Severity: {alert.severity}
              </div>

              <div>
                Status: {alert.status}
              </div>

              <div>
                Type: {alert.alert_type}
              </div>

              <div>
                Lat:{" "}
                {Number(alert.latitude).toFixed(5)}
              </div>

              <div>
                Lon:{" "}
                {Number(alert.longitude).toFixed(5)}
              </div>
            </div>
          </Popup>
        </CircleMarker>
      );
    })} */}

          {showAlerts &&
            Array.from(topAlertByLocation.entries()).map(([locationKey, { topAlert, locationAlerts }]) => {
              const topStatus = String(topAlert.status ?? "").toUpperCase();
              const topSeverity = String(topAlert.severity ?? "").toUpperCase();

              const severityColor =
                topSeverity === "CRITICAL" ? "#ef4444"
                  : topSeverity === "HIGH" ? "#f97316"
                    // : topSeverity === "MEDIUM" ? "#f59e0b"
                    : topSeverity === "MEDIUM" ? "#eab308"
                      : topSeverity === "LOW" ? "#84cc16"
                        : "#94a3b8";

              // const isNew = topStatus === "NEW";
              // const radius = isNew ? (blinkOn ? 13 : 7) : 8;

              const isNew = topStatus === "NEW";
              const isAck = topStatus === "ACKNOWLEDGED";
              const isInProgress = topStatus === "IN_PROGRESS";
              const isResolved = topStatus === "RESOLVED";

              // const radius = isNew
              //   ? (blinkOn ? 13 : 7)
              //   : isInProgress
              //     ? (blinkOn ? 10 : 8)
              //     : 8;
              const radius = isNew ? (blinkOn ? 13 : 7) : 8;

              // return (
              //   <CircleMarker
              //     key={locationKey}
              //     pane="alerts-pane"
              //     center={[Number(topAlert.latitude), Number(topAlert.longitude)]}
              //     radius={radius}
              //     interactive={true}
              //     bubblingMouseEvents={false}
              //     // pathOptions={{
              //     //   color: severityColor,
              //     //   fillColor: severityColor,
              //     //   fillOpacity: isNew ? 0.75 : 0.5,
              //     //   weight: isNew ? 2.5 : 1.5,
              //     // }}
              //     pathOptions={{
              //       color: severityColor,
              //       fillColor: isResolved ? "transparent" : severityColor,
              //       fillOpacity: isResolved ? 0 : isNew ? 0.75 : 0.5,
              //       weight: isNew ? 2.5 : isResolved ? 2 : 1.5,
              //       dashArray: isResolved ? "4 3" : isInProgress ? "6 3" : undefined,
              //     }}

              //     eventHandlers={{
              //       click: (e) => {
              //         e.originalEvent.stopPropagation();
              //         setHighlightedAssetId(topAlert.asset_id ?? null);
              //         e.target.openPopup();
              //       },
              //     }}
              //   >
              //     <Popup autoClose={false} closeOnClick={false}>
              //       <div style={{
              //         minWidth: 220,
              //         color: "#f8fafc",
              //         background: "rgba(15,23,42,0.96)",
              //         padding: "12px",
              //         borderRadius: "10px",
              //       }}>
              //         {locationAlerts.map((alert, index) => {
              //           const alertSeverityColor =
              //             String(alert.severity).toUpperCase() === "CRITICAL" ? "#ef4444"
              //             : String(alert.severity).toUpperCase() === "HIGH" ? "#f97316"
              //             : String(alert.severity).toUpperCase() === "MEDIUM" ? "#f59e0b"
              //             : String(alert.severity).toUpperCase() === "LOW" ? "#84cc16"
              //             : "#94a3b8";

              //           return (
              //             <div key={alert.id} style={{
              //               marginBottom: index < locationAlerts.length - 1 ? 12 : 0,
              //               paddingBottom: index < locationAlerts.length - 1 ? 12 : 0,
              //               borderBottom: index < locationAlerts.length - 1 ? "1px solid rgba(255,255,255,0.1)" : "none",
              //             }}>
              //               <div style={{ fontWeight: 700, color: alertSeverityColor, marginBottom: 6 }}>
              //                 {alert.alert_name ?? "ALERT"}
              //               </div>
              //               <div style={{ fontSize: 12 }}>Severity: {alert.severity}</div>
              //               <div style={{ fontSize: 12 }}>Status: {alert.status}</div>
              //               <div style={{ fontSize: 12 }}>Type: {alert.alert_type}</div>
              //               <div style={{ fontSize: 12 }}>Lat: {Number(alert.latitude).toFixed(5)}</div>
              //               <div style={{ fontSize: 12 }}>Lon: {Number(alert.longitude).toFixed(5)}</div>
              //             </div>
              //           );
              //         })}
              //       </div>
              //     </Popup>
              //   </CircleMarker>
              // );

              return (
                <Fragment key={locationKey}>
                  <CircleMarker
                    pane="alerts-pane"
                    center={[Number(topAlert.latitude), Number(topAlert.longitude)]}
                    radius={radius}
                    interactive={true}
                    bubblingMouseEvents={false}
                    pathOptions={{
                      color: severityColor,
                      fillColor: isResolved ? "transparent" : severityColor,
                      // fillOpacity: isResolved ? 0 : isNew ? 0.75 : 0.5,
                      // fillOpacity: isResolved ? 0 : isInProgress ? 0 : isNew ? 0.75 : 0.55,
                      // fillOpacity: isResolved ? 0 : isInProgress ? 0 : isNew ? 0.75 : isAck ? 0.55 : 0.55,
                      fillOpacity: isResolved ? 0 : isInProgress ? 0.55 : isNew ? 0.75 : isAck ? 0.75 : 0.75,

                      weight: isNew ? 2.5 : isResolved ? 2 : 1.5,
                      dashArray: isResolved ? "4 3" : isInProgress ? "6 3" : undefined,
                    }}
                    // eventHandlers={{
                    //   click: (e) => {
                    //     e.originalEvent.stopPropagation();
                    //     setHighlightedAssetId(topAlert.asset_id ?? null);
                    //   },
                    // }}
                    // eventHandlers={{
                    //   click: (e) => {
                    //     e.originalEvent.stopPropagation();
                    //     setOpenPopupAlertIds(prev => {
                    //       const next = new Set(prev);
                    //       const anyOpen = locationAlerts.some(a => prev.has(a.id));
                    //       if (anyOpen) {
                    //         locationAlerts.forEach(a => next.delete(a.id));
                    //       } else {
                    //         locationAlerts.forEach(a => next.add(a.id));
                    //       }
                    //       return next;
                    //     });
                    //   },
                    // }}

                    // eventHandlers={{
                    //   click: (e) => {
                    //     e.originalEvent.stopPropagation();
                    //     const anyOpen = locationAlerts.some(a => openPopupAlertIds.has(a.id));
                    //     if (anyOpen) {
                    //       setOpenPopupAlertIds(prev => {
                    //         const next = new Set(prev);
                    //         locationAlerts.forEach(a => next.delete(a.id));
                    //         return next;
                    //       });
                    //     } else {
                    //       setOpenPopupAlertIds(prev => {
                    //         const next = new Set(prev);
                    //         locationAlerts.forEach(a => next.add(a.id));
                    //         return next;
                    //       });
                    // Explicitly open all popups
                    // setTimeout(() => {
                    //   locationAlerts.forEach(a => {
                    //     popupRefs.current.get(a.id)?.openOn(mapRef.current!);
                    //   });
                    // }, 50);
                    // setTimeout(() => {
                    //   locationAlerts.forEach(a => {
                    //     const popup = popupRefs.current.get(a.id);
                    //     if (popup && mapRef.current) {
                    //       popup.openOn(mapRef.current);
                    //     }
                    //   });
                    // }, 100);
                    eventHandlers={{
                      click: (e) => {
                        e.originalEvent.stopPropagation();
                        if (activeLocationKey === locationKey) {
                          setActiveLocationKey(null);
                          setAlertPopupScreenPos(null);
                          setOpenPopupAlertIds(new Set());
                        } else {
                          const map = mapRef.current;
                          if (map) {
                            const point = map.latLngToContainerPoint([
                              Number(topAlert.latitude),
                              Number(topAlert.longitude),
                            ]);
                            setAlertPopupScreenPos({ x: point.x, y: point.y });
                          }
                          setActiveLocationKey(locationKey);
                          setOpenPopupAlertIds(new Set(locationAlerts.map(a => a.id)));
                        }
                      },
                    }}

                  />
                  {/* {locationAlerts.map((alert) => {
          if (!openPopupAlertIds.has(alert.id)) return null;
          const alertSeverityColor =
            String(alert.severity).toUpperCase() === "CRITICAL" ? "#ef4444"
            : String(alert.severity).toUpperCase() === "HIGH" ? "#f97316"
            // : String(alert.severity).toUpperCase() === "MEDIUM" ? "#f59e0b"
            : String(alert.severity).toUpperCase() === "MEDIUM" ? "#eab308"
            : String(alert.severity).toUpperCase() === "LOW" ? "#84cc16"
            : "#94a3b8";
          return (
            <CircleMarker
              key={alert.id}
              pane="alerts-pane"
              center={[Number(alert.latitude), Number(alert.longitude)]}
              // // radius={0}
              // radius={1}
              // // interactive={false}
              // interactive={true}
              // pathOptions={{ opacity: 0, fillOpacity: 0 }}
              radius={1}
              interactive={true}
              bubblingMouseEvents={false}
              pathOptions={{ opacity: 0, fillOpacity: 0 }}
            > */}
                  {/* <Popup autoClose={false} closeOnClick={false}>
              <Popup
                ref={(popup) => {
                  if (popup) popupRefs.current.set(alert.id, popup);
                }}
                autoClose={false}
                closeOnClick={false}
              >
                <div style={{
                  minWidth: 200,
                  color: "#f8fafc",
                  background: "rgba(15,23,42,0.96)",
                  padding: "12px",
                  borderRadius: "10px",
                  border: `1px solid ${alertSeverityColor}44`,
                }}>
                  <div style={{ fontWeight: 700, color: alertSeverityColor, marginBottom: 8 }}>
                    {alert.alert_name ?? "ALERT"}
                  </div>
                  <div style={{ fontSize: 12 }}>Severity: {alert.severity}</div>
                  <div style={{ fontSize: 12 }}>Status: {alert.status}</div>
                  <div style={{ fontSize: 12 }}>Type: {alert.alert_type}</div>
                  <div style={{ fontSize: 12 }}>Lat: {Number(alert.latitude).toFixed(5)}</div>
                  <div style={{ fontSize: 12 }}>Lon: {Number(alert.longitude).toFixed(5)}</div>
                </div>
              </Popup>
            </CircleMarker>
          );
        })} */}
                  {/* {locationAlerts.map((alert, index) => {
          if (!openPopupAlertIds.has(alert.id)) return null;
          const alertSeverityColor =
            String(alert.severity).toUpperCase() === "CRITICAL" ? "#ef4444"
            : String(alert.severity).toUpperCase() === "HIGH" ? "#f97316"
            : String(alert.severity).toUpperCase() === "MEDIUM" ? "#eab308"
            : String(alert.severity).toUpperCase() === "LOW" ? "#84cc16"
            : "#94a3b8";
          return (
            <CircleMarker
              key={`popup-${alert.id}`}
              pane="alerts-pane"
              center={[
                Number(topAlert.latitude) + (index + 1) * 0.0002,
                Number(topAlert.longitude) + (index + 1) * 0.0002,
              ]}
              radius={6}
              interactive={true}
              bubblingMouseEvents={false}
              pathOptions={{
                color: alertSeverityColor,
                fillColor: alertSeverityColor,
                fillOpacity: 0.85,
                weight: 1.5,
              }}
            >
              <Popup
                autoClose={false}
                closeOnClick={false}
                eventHandlers={{
                  remove: () => {
                    setOpenPopupAlertIds(prev => {
                      const next = new Set(prev);
                      next.delete(alert.id);
                      return next;
                    });
                  },
                }}
              >
                <div style={{
                  minWidth: 200,
                  color: "#f8fafc",
                  background: "rgba(15,23,42,0.96)",
                  padding: "12px",
                  borderRadius: "10px",
                  border: `1px solid ${alertSeverityColor}44`,
                }}>
                  <div style={{ fontWeight: 700, color: alertSeverityColor, marginBottom: 8 }}>
                    {alert.alert_name ?? "ALERT"}
                  </div>
                  <div style={{ fontSize: 12 }}>Severity: {alert.severity}</div>
                  <div style={{ fontSize: 12 }}>Status: {alert.status}</div>
                  <div style={{ fontSize: 12 }}>Type: {alert.alert_type}</div>
                  <div style={{ fontSize: 12 }}>Lat: {Number(alert.latitude).toFixed(5)}</div>
                  <div style={{ fontSize: 12 }}>Lon: {Number(alert.longitude).toFixed(5)}</div>
                </div>
              </Popup>
            </CircleMarker>
          );
        })} */}

                </Fragment>
              );
            })}

        </Pane>

        {showSignals &&
          showTriangulationOverlay &&
          showHeatOverlay &&
          heatCells.map((cell, index) => (
            <CircleMarker
              key={`heat-${cell.latitude_bucket}-${cell.longitude_bucket}-${index}`}
              center={[cell.latitude_bucket, cell.longitude_bucket]}
              radius={Math.max(4, 10 * cell.density) * lowZoomStyleScale}
              pathOptions={{
                color: getHeatCellColor(cell.density),
                fillColor: getHeatCellColor(cell.density),
                fillOpacity: Math.min(0.55, 0.1 + cell.density * 0.4),
                weight: 1.2,
                opacity: 0.7,
              }}
            >
              <Popup>
                <div>
                  <strong>Probability Cell</strong>
                  <div>Density: {cell.density.toFixed(2)}</div>
                  <div>
                    {cell.latitude_bucket.toFixed(5)},{" "}
                    {cell.longitude_bucket.toFixed(5)}
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          ))}

        {showSignals &&
          showTriangulationOverlay &&
          visibleTriangulation?.rays.map((ray) => (
            <Fragment key={`tri-ray-group-${ray.source_id}`}>
              <Polyline
                key={`tri-ray-halo-${ray.source_id}`}
                positions={[
                  [ray.source_latitude, ray.source_longitude],
                  [ray.end_latitude, ray.end_longitude],
                ]}
                pathOptions={{
                  color: "#f8fafc",
                  weight: Math.min(6.8, 4.2 * lowZoomStyleScale),
                  opacity: 0.5,
                }}
              />
              <Polyline
                key={`tri-ray-${ray.source_id}`}
                positions={[
                  [ray.source_latitude, ray.source_longitude],
                  [ray.end_latitude, ray.end_longitude],
                ]}
                pathOptions={{
                  color:
                    triangulationRayColorBySource.get(ray.source_id) ??
                    "#ef4444",
                  weight: Math.min(5.4, 3.2 * lowZoomStyleScale),
                  dashArray: "8 6",
                  opacity: 0.9,
                }}
              >
                <Popup>
                  <div>
                    <strong>{ray.source_id}</strong>
                    <div>Bearing: {ray.bearing_deg.toFixed(1)} deg</div>
                    <div>Confidence: {(ray.confidence * 100).toFixed(1)}%</div>
                  </div>
                </Popup>
              </Polyline>
            </Fragment>
          ))}

        {showSignals &&
          showTriangulationOverlay &&
          triangulationIntersections.map((point, index) => (
            <CircleMarker
              key={`tri-x-${index}`}
              center={[point.latitude, point.longitude]}
              radius={4.2 * lowZoomStyleScale}
              pathOptions={{
                color: "#f8fafc",
                fillColor: "#f59e0b",
                fillOpacity: 0.92,
                weight: 1.5,
              }}
            >
              <Popup>
                <div>
                  <strong>Triangulation Intersection</strong>
                  <div>
                    {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          ))}

        {showSignals && showTriangulationOverlay && triangulationCentroid && (
          <>
            <CircleMarker
              center={triangulationCentroid}
              radius={12 * lowZoomStyleScale}
              pathOptions={{
                color: "#22c55e",
                fillColor: "#22c55e",
                fillOpacity: 0.12,
                weight: 1,
              }}
            />
            <CircleMarker
              center={triangulationCentroid}
              radius={7 * lowZoomStyleScale}
              pathOptions={{
                color: "#22c55e",
                fillColor: "#22c55e",
                fillOpacity: 0.88,
                weight: 2,
              }}
            >
              <Popup>
                <div>
                  <strong>Estimated Emitter</strong>
                  <div>
                    {triangulationCentroid[0].toFixed(5)},{" "}
                    {triangulationCentroid[1].toFixed(5)}
                  </div>
                  {typeof triangulation?.confidence_level === "number" && (
                    <div>
                      Confidence:{" "}
                      {(triangulation.confidence_level * 100).toFixed(1)}%
                    </div>
                  )}
                  {triangulation?.warning && <div>{triangulation.warning}</div>}
                </div>
              </Popup>
            </CircleMarker>
          </>
        )}

        {showSignals &&
          showTriangulationOverlay &&
          triangulationPolygon && triangulationPolygon.length > 2 && (
            <Polygon
              positions={triangulationPolygon}
              pathOptions={{
                color: "#22c55e",
                weight: Math.min(3.8, 2.4 * lowZoomStyleScale),
                dashArray: "11 7",
                fillOpacity: 0.16,
              }}
            />
          )}

        {showSignals &&
          signals.map((signal) => (
            <CircleMarker
              key={`sig-${signal.id}`}
              center={[signal.latitude, signal.longitude]}
              radius={5 * lowZoomStyleScale}
              pathOptions={{
                color: "#0ea5e9",
                fillColor: "#0ea5e9",
                fillOpacity: 0.8,
              }}
            >
              <Popup>
                <div>
                  <div>Frequency: {signal.frequency}</div>
                  <div>Modulation: {signal.modulation}</div>
                  <div>Power: {signal.power_level}</div>
                  <div>
                    Detected: {new Date(signal.detected_at).toLocaleString()}
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          ))}

        {tcpPointerLine && (
          <Polyline
            positions={[tcpPointerLine.start, tcpPointerLine.end]}
            pathOptions={{
              color: "#f43f5e",
              weight: 3,
              dashArray: "10 5",
              opacity: 0.9,
            }}
          />
        )}
        {/* 🔥 DF BEARING LINES (NEW) */}
        {showTriangulationOverlay &&
          visibleDfBearingLines &&
          visibleDfBearingLines.map((line) => {
            const color = getColorFromId(line.key); // 👈 ADD THIS

            return (
              <Polyline
                key={line.key}
                positions={line.positions}
                pathOptions={{
                  color, // 👈 USE THIS
                  weight: 4,
                  dashArray: "10 6",
                  opacity: 0.95,
                }}
              />
            );
          })}
        {/* 🔥 LINE OF BEARING (LOB) INTERSECTION OVERLAY */}
        {showTriangulationOverlay &&
          lobIntersections.map((pt) => (
            <CircleMarker
              key={pt.id}
              center={[pt.lat, pt.lon]}
              radius={5 * lowZoomStyleScale}
              pathOptions={{
                color: "#ffffff",
                fillColor: "#f97316",
                fillOpacity: 0.95,
                weight: 1.5,
              }}
              eventHandlers={{
                click: (e) => {
                  e.originalEvent?.stopPropagation();
                  setHiddenIntersectionCardIds((prev) => {
                    if (!prev.has(pt.id)) return prev;
                    const next = new Set(prev);
                    next.delete(pt.id);
                    return next;
                  });
                },
              }}
            >
              {showLobCards && (
              <Tooltip
                permanent={true}
                direction="right"
                offset={[8, 0]}
                className="lob-interactive-annotation-container"
              >
                <div
                  className={`lob-interactive-card ${hiddenIntersectionCardIds.has(pt.id) ? "lob-card-hidden" : "lob-card-visible"}`}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
                    <div>
                      <div>Latitude: {pt.lat.toFixed(6)}</div>
                      <div>Longitude: {pt.lon.toFixed(6)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        setHiddenIntersectionCardIds((prev) => new Set(prev).add(pt.id));
                      }}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "#64748b",
                        cursor: "pointer",
                        padding: "0 2px",
                        fontSize: "14px",
                        lineHeight: "1",
                        fontWeight: "bold",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        transition: "color 0.15s ease",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = "#0f172a")}
                      onMouseLeave={(e) => (e.currentTarget.style.color = "#64748b")}
                      title="Dismiss card (Click marker to restore)"
                    >
                      ×
                    </button>
                  </div>
                  {pt.dfDistances && pt.dfDistances.length > 0
                    ? pt.dfDistances.map((d, dIdx) => (
                      <div key={dIdx}>
                        Distance from {d.name}: {d.distanceKm.toFixed(1)} km
                      </div>
                    ))
                    : typeof pt.distanceKm === "number" && !isNaN(pt.distanceKm) && (
                      <div>Distance from {pt.df1 || "DF"}: {pt.distanceKm.toFixed(1)} km</div>
                    )}
                </div>
              </Tooltip>
              )}
            </CircleMarker>
          ))}
        {/* DOA ANGLE VISUALIZATION (INSIDE DF CIRCLES) */}
        {showAssets &&
          showRangeOverlays &&
          showTriangulationOverlay &&
          directionFinderAssets.map((asset) => {
            const radiusM = getAssetCircleRadiusMeters(asset);
            if (!radiusM || radiusM <= 0) return null;

            const center: [number, number] = [asset.latitude, asset.longitude];

            // 1. North Reference Line (0° True North)
            const northEnd = destinationPointFromBearing(center, 0, radiusM);
            const northLabelPos = destinationPointFromBearing(
              center,
              0,
              radiusM * 0.76,
            );

            // Fetch Backend DOA accurately from existing state without modifying backend/state
            const rawDoa =
              typeof asset.bearing_deg === "number" && !isNaN(asset.bearing_deg)
                ? asset.bearing_deg
                : dfBearingLines?.find(
                  (l) =>
                    l.key.includes(asset.id) ||
                    l.key.includes(asset.name) ||
                    (asset.signal_source && l.key.includes(asset.signal_source)),
                )?.bearing ??
                stations?.find(
                  (s) =>
                    s.system_id === asset.id ||
                    s.system_id === asset.name ||
                    (asset.signal_source && s.system_id === asset.signal_source),
                )?.bearing ??
                latestBySystem[asset.id]?.doa ??
                latestBySystem[asset.name]?.doa ??
                (asset.signal_source
                  ? latestBySystem[asset.signal_source]?.doa
                  : undefined) ??
                stations?.find(
                  (s) =>
                    Math.abs(s.lat - asset.latitude) < 0.0001 &&
                    Math.abs(s.lon - asset.longitude) < 0.0001,
                )?.bearing ??
                dfBearingLines?.find(
                  (l) =>
                    l.positions &&
                    l.positions[0] &&
                    Math.abs(l.positions[0][0] - asset.latitude) < 0.0001 &&
                    Math.abs(l.positions[0][1] - asset.longitude) < 0.0001,
                )?.bearing;

            const doa =
              typeof rawDoa === "number" && !isNaN(rawDoa)
                ? ((rawDoa % 360) + 360) % 360
                : null;

            if (doa === null) return null;

            // 2. DOA Angle Arc (clockwise from North to Existing LOB)
            const arcPositions: [number, number][] = [];
            const arcRadiusM = radiusM * 0.35;
            if (doa !== null) {
              const steps = Math.max(15, Math.ceil(doa / 3));
              for (let i = 0; i <= steps; i++) {
                const angle = (i / steps) * doa;
                arcPositions.push(
                  destinationPointFromBearing(center, angle, arcRadiusM),
                );
              }
            }

            // 3. DOA Degree Label (near midpoint of angle arc, slightly offset)
            const midAngleDeg = doa !== null ? doa / 2 : 0;
            const labelRadiusM = arcRadiusM * 1.18;
            const doaLabelPos =
              doa !== null
                ? destinationPointFromBearing(center, midAngleDeg, labelRadiusM)
                : null;
            const doaLabelText =
              doa !== null
                ? Number.isInteger(doa)
                  ? `${doa}°`
                  : `${Number(doa.toFixed(1))}°`
                : "";

            const compassGeom = dfCompassGeometry.get(asset.id || asset.name || `${asset.latitude}-${asset.longitude}`);

            // Internal tactical DOA arrow positions (from near center 0.04R to inner compass perimeter 0.94R)
            const doaArrowStart =
              doa !== null
                ? destinationPointFromBearing(center, doa, radiusM * 0.04)
                : null;
            const doaArrowEnd =
              doa !== null
                ? destinationPointFromBearing(center, doa, radiusM * 0.94)
                : null;
            const matchingLine = dfBearingLines?.find(
              (l) =>
                l.key.includes(asset.id) ||
                l.key.includes(asset.name) ||
                (asset.signal_source && l.key.includes(asset.signal_source)),
            );
            const doaColor = matchingLine
              ? getColorFromId(matchingLine.key)
              : getColorFromId(asset.id || asset.name || `${asset.latitude}-${asset.longitude}`);

            return (
              <Fragment key={`doa-vis-${asset.id}`}>
                {/* North Reference Line */}
                <Polyline
                  positions={[center, northEnd]}
                  pathOptions={{
                    color: "#18181b",
                    weight: 2,
                    dashArray: "3 5",
                    opacity: 0.85,
                    interactive: false,
                  }}
                />
                {(!compassGeom || compassGeom.visibilityMode !== "LOW") && (
                  <Marker
                    position={northLabelPos}
                    icon={L.divIcon({
                      className: "",
                      html: `<div style="color: #f8fafc; font-weight: 700; font-size: 11px; font-family: monospace; white-space: nowrap; text-align: center;">0°</div>`,
                      iconSize: [26, 18],
                      iconAnchor: [13, 9],
                    })}
                    interactive={false}
                  />
                )}

                {/* Red DOA Arc */}
                {doa !== null && arcPositions.length > 1 && (
                  <Polyline
                    positions={arcPositions}
                    pathOptions={{
                      color: "#ef4444",
                      weight: 3.5,
                      opacity: 0.95,
                      lineCap: "round",
                      lineJoin: "round",
                      interactive: false,
                    }}
                  />
                )}

                {/* DOA Degree Label */}
                {doa !== null && doaLabelPos && (
                  <Marker
                    position={doaLabelPos}
                    icon={L.divIcon({
                      className: "",
                      html: `<div style="color: #ef4444; font-weight: 800; font-size: 12px; background: rgba(255, 255, 255, 0.9); padding: 1px 6px; border-radius: 4px; border: 1.5px solid #f87171; box-shadow: 0 1px 2px rgba(0,0,0,0.15); white-space: nowrap; text-align: center;">${doaLabelText}</div>`,
                      iconSize: [40, 20],
                      iconAnchor: [20, 10],
                    })}
                    interactive={false}
                  />
                )}

                {/* ── VISUAL COMPASS PERIMETER TICKS ── */}
                {compassGeom && compassGeom.majorTicks && compassGeom.majorTicks.length > 0 && (
                  <Polyline
                    positions={compassGeom.majorTicks}
                    pathOptions={{
                      color: "#f8fafc",
                      weight: 2.5,
                      opacity: 0.9,
                      interactive: false,
                    }}
                  />
                )}
                {compassGeom && compassGeom.mediumTicks && compassGeom.mediumTicks.length > 0 && (
                  <Polyline
                    positions={compassGeom.mediumTicks}
                    pathOptions={{
                      color: "#cbd5e1",
                      weight: 1.5,
                      opacity: 0.7,
                      interactive: false,
                    }}
                  />
                )}
                {compassGeom && compassGeom.minorTicks && compassGeom.minorTicks.length > 0 && (
                  <Polyline
                    positions={compassGeom.minorTicks}
                    pathOptions={{
                      color: "#94a3b8",
                      weight: 1,
                      opacity: 0.45,
                      interactive: false,
                    }}
                  />
                )}

                {/* ── TACTICAL NORTH POINTER ABOVE 0° ── */}
                {compassGeom && compassGeom.northPointerPos && compassGeom.northPointerPos[0] !== 0 && (
                  <Marker
                    position={compassGeom.northPointerPos}
                    icon={L.divIcon({
                      className: "",
                      html: `<div style="display: flex; align-items: center; justify-content: center; width: 16px; height: 22px;"><svg viewBox="0 0 16 22" width="14" height="20" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M7 0L14 11L7 22L0 11L7 0Z" fill="#18181b" stroke="#cbd5e1" stroke-width="1.5"/><path d="M7 4L10 11L7 18L4 11L7 4Z" fill="#f8fafc" opacity="0.6"/></svg></div>`,
                      iconSize: [16, 22],
                      iconAnchor: [8, 11],
                    })}
                    interactive={false}
                  />
                )}

                {/* ── INTERNAL TACTICAL DOA ARROW OVERLAY ── */}
                {doa !== null && doaArrowStart && doaArrowEnd && (!compassGeom || compassGeom.visibilityMode !== "LOW") && (
                  <Polyline
                    positions={[doaArrowStart, doaArrowEnd]}
                    pathOptions={{
                      color: doaColor,
                      weight: 3.5,
                      opacity: 0.95,
                      interactive: false,
                    }}
                  />
                )}
                {doa !== null && doaArrowEnd && (!compassGeom || compassGeom.visibilityMode !== "LOW") && (
                  <Marker
                    position={doaArrowEnd}
                    icon={L.divIcon({
                      className: "",
                      html: `<div style="display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; transform: rotate(${doa}deg); transform-origin: center center;"><svg viewBox="0 0 22 22" width="20" height="20" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M11 2L18 19L11 15L4 19L11 2Z" fill="${doaColor}" stroke="#18181b" stroke-width="1.5" stroke-linejoin="round"/></svg></div>`,
                      iconSize: [22, 22],
                      iconAnchor: [11, 11],
                    })}
                    interactive={false}
                  />
                )}

                {/* ── VISUAL COMPASS MARKINGS (DEGREE LABELS & CARDINALS) ── */}
                {compassGeom && compassGeom.degreeLabels.map((item: { heading: number; pos: [number, number]; label: string; }) => (<Marker key={`compass-deg-${asset.id}-${item.heading}`} position={item.pos} icon={L.divIcon({ className: "", html: ` <div style=" color: #f8fafc; font-weight: 700; font-size: 11px; font-family: monospace; white-space: nowrap; text-align: center; " > ${item.label} </div> `, iconSize: [30, 18], iconAnchor: [15, 9], })} interactive={false} />))}

                {compassGeom && compassGeom.cardinalLabels.map((item: { heading: number; pos: [number, number]; label: string; }) => (<Marker key={`compass-cardinal-${asset.id}-${item.heading}`} position={item.pos} icon={L.divIcon({ className: "", html: ` <div style=" color: #FF3B30; font-weight: 900; font-size: 18px; white-space: nowrap; text-align: center; font-family: monospace, sans-serif; letter-spacing: 1px; " > ${item.label} </div> `, iconSize: [26, 26], iconAnchor: [13, 13], })} interactive={false} />))}
              </Fragment>
            );
          })}

        {/* ── APU TACTICAL COMPASS OVERLAY (Perimeter ticks, degree labels, cardinal markers, and antenna pointer) ── */}
        {showAssets &&
          showRangeOverlays &&
          apuAssets.map((asset) => {
            const compassGeom = apuCompassGeometry.get(asset.id || asset.name || `${asset.latitude}-${asset.longitude}`);
            if (!compassGeom || compassGeom.visibilityMode === "LOW") return null;

            const radiusM = compassGeom.radiusM || 500;
            const center: [number, number] = [asset.latitude, asset.longitude];

            // 1. North Reference Line (0° True North)
            const northEnd = destinationPointFromBearing(center, 0, radiusM);
            const northLabelPos = destinationPointFromBearing(center, 0, radiusM * 0.76);

            // Antenna angle/bearing (live APU angle, or asset.bearing_deg, or 0)
            const liveAngle = apuLiveAngles[asset.id];

              const antBearing =
                typeof liveAngle === "number"
                  ? liveAngle
                  : typeof asset.bearing_deg === "number" &&
                      Number.isFinite(asset.bearing_deg)
                    ? ((asset.bearing_deg % 360) + 360) % 360
                    : 0;

            // Field of view: only the part of the compass inside the wedge is shown.
            const apuFovOverlay = apuFovDegOf(asset);
            const inFov = (heading: number) =>
              apuFovOverlay === null || angularDiffDeg(heading, antBearing) <= apuFovOverlay / 2 + 0.01;
            const fovTicks =
              apuFovOverlay === null ? null : buildApuFovTicks(center, radiusM, compassGeom.visibilityMode, inFov);
            const northInFov = inFov(0);

            // Angle arc (0° North -> antenna bearing). Only the part inside the FOV wedge is drawn.
            const arcRadiusM = radiusM * 0.35;
            const arcSegments: [number, number][][] = [];
            const visibleAngles: number[] = [];
            {
              const steps = Math.max(15, Math.ceil(antBearing / 3));
              let current: [number, number][] = [];
              for (let i = 0; i <= steps; i++) {
                const angle = (i / steps) * antBearing;
                if (inFov(angle)) {
                  current.push(destinationPointFromBearing(center, angle, arcRadiusM));
                  visibleAngles.push(angle);
                } else if (current.length) {
                  arcSegments.push(current);
                  current = [];
                }
              }
              if (current.length) arcSegments.push(current);
            }

            const midAngleDeg = visibleAngles.length
              ? (visibleAngles[0] + visibleAngles[visibleAngles.length - 1]) / 2
              : antBearing;
            const labelRadiusM = arcRadiusM * 1.18;
            const antLabelPos = destinationPointFromBearing(center, midAngleDeg, labelRadiusM);

            const arrowStart = antBearing !== null ? destinationPointFromBearing(center, antBearing, radiusM * 0.04) : null;
            const arrowEnd = antBearing !== null ? destinationPointFromBearing(center, antBearing, radiusM * 0.94) : null;

            return (
              <Fragment key={`apu-tactical-compass-${asset.id}`}>
                {/* North Reference Line */}
                <Polyline
                  positions={northInFov ? [center, northEnd] : []}
                  pathOptions={{
                    color: "#38bdf8",
                    weight: 2,
                    dashArray: "3 5",
                    opacity: 0.85,
                    interactive: false,
                  }}
                />

                {/* 0° Label (only when north is inside the FOV) */}
                {northInFov && (
                  <Marker
                    position={northLabelPos}
                    icon={L.divIcon({
                      className: "",
                      html: `<div style="color: #f8fafc; font-weight: 700; font-size: 11px; font-family: monospace; white-space: nowrap; text-align: center;">0°</div>`,
                      iconSize: [26, 18],
                      iconAnchor: [13, 9],
                    })}
                    interactive={false}
                  />
                )}

                {/* Antenna Bearing Arc */}
                {arcSegments.filter((seg) => seg.length > 1).map((seg, idx) => (
                  <Polyline
                    key={`apu-ant-arc-${asset.id}-${idx}`}
                    positions={seg}
                    pathOptions={{
                      color: "#38bdf8",
                      weight: 3,
                      opacity: 0.95,
                      lineCap: "round",
                      lineJoin: "round",
                      interactive: false,
                    }}
                  />
                ))}

                {/* Antenna Degree Label */}
                {antLabelPos && (
                  <Marker
                    position={antLabelPos}
                    icon={L.divIcon({
                      className: "",
                      html: `<div style="color: #38bdf8; font-weight: 800; font-size: 12px; background: rgba(15, 23, 42, 0.9); padding: 1px 6px; border-radius: 4px; border: 1.5px solid #38bdf8; box-shadow: 0 1px 4px rgba(0,0,0,0.4); white-space: nowrap; text-align: center;">${Math.round(antBearing)}°</div>`,
                      iconSize: [40, 20],
                      iconAnchor: [20, 10],
                    })}
                    interactive={false}
                  />
                )}

                {/* ── VISUAL COMPASS PERIMETER TICKS ── */}
                {compassGeom.majorTicks && compassGeom.majorTicks.length > 0 && (
                  <Polyline
                    positions={fovTicks ? fovTicks.major : compassGeom.majorTicks}
                    pathOptions={{
                      color: "#f8fafc",
                      weight: 2.5,
                      opacity: 0.9,
                      interactive: false,
                    }}
                  />
                )}
                {compassGeom.mediumTicks && compassGeom.mediumTicks.length > 0 && (
                  <Polyline
                    positions={fovTicks ? fovTicks.medium : compassGeom.mediumTicks}
                    pathOptions={{
                      color: "#cbd5e1",
                      weight: 1.5,
                      opacity: 0.7,
                      interactive: false,
                    }}
                  />
                )}
                {compassGeom.minorTicks && compassGeom.minorTicks.length > 0 && (
                  <Polyline
                    positions={fovTicks ? fovTicks.minor : compassGeom.minorTicks}
                    pathOptions={{
                      color: "#94a3b8",
                      weight: 1,
                      opacity: 0.45,
                      interactive: false,
                    }}
                  />
                )}

                {/* ── TACTICAL NORTH POINTER ABOVE 0° ── */}
                {northInFov && compassGeom.northPointerPos && compassGeom.northPointerPos[0] !== 0 && (
                  <Marker
                    position={compassGeom.northPointerPos}
                    icon={L.divIcon({
                      className: "",
                      html: `<div style="display: flex; align-items: center; justify-content: center; width: 16px; height: 22px;"><svg viewBox="0 0 16 22" width="14" height="20" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M7 0L14 11L7 22L0 11L7 0Z" fill="#0284c7" stroke="#38bdf8" stroke-width="1.5"/><path d="M7 4L10 11L7 18L4 11L7 4Z" fill="#f8fafc" opacity="0.6"/></svg></div>`,
                      iconSize: [16, 22],
                      iconAnchor: [8, 11],
                    })}
                    interactive={false}
                  />
                )}

                {/* ── ANTENNA POSITIONER ARROW ── */}
                {antBearing !== null && arrowStart && arrowEnd && (
                  <>
                    <Polyline
                      positions={[arrowStart, arrowEnd]}
                      pathOptions={{
                        color: "#38bdf8",
                        weight: 3.5,
                        opacity: 0.95,
                        interactive: false,
                      }}
                    />
                    <Marker
                      position={arrowEnd}
                      icon={L.divIcon({
                        className: "",
                        html: `<div style="display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; transform: rotate(${antBearing}deg); transform-origin: center center;"><svg viewBox="0 0 22 22" width="20" height="20" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M11 2L18 19L11 15L4 19L11 2Z" fill="#38bdf8" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round"/></svg></div>`,
                        iconSize: [22, 22],
                        iconAnchor: [11, 11],
                      })}
                      interactive={false}
                    />
                  </>
                )}

                {/* ── VISUAL COMPASS DEGREE LABELS ── */}
                {compassGeom.degreeLabels.filter((item: { heading: number }) => inFov(item.heading)).map((item: { heading: number; label: string; pos: [number, number] }) => (
                  <Marker
                    key={`apu-compass-deg-${asset.id}-${item.heading}`}
                    position={item.pos}
                    icon={L.divIcon({
                      className: "",
                      html: `<div style="color: #f8fafc; font-weight: 700; font-size: 11px; font-family: monospace; white-space: nowrap; text-align: center;">${item.label}</div>`,
                      iconSize: [30, 18],
                      iconAnchor: [15, 9],
                    })}
                    interactive={false}
                  />
                ))}

                {/* ── VISUAL COMPASS CARDINAL MARKERS (N, E, S, W) ── */}
                {compassGeom.cardinalLabels.filter((item: { heading: number }) => inFov(item.heading)).map((item: { heading: number; label: string; pos: [number, number] }) => (
                  <Marker
                    key={`apu-compass-cardinal-${asset.id}-${item.heading}`}
                    position={item.pos}
                    icon={L.divIcon({
                      className: "",
                      html: `<div style="color: ${item.label === "N" ? "#FF3B30" : "#38bdf8"}; font-weight: 900; font-size: 18px; white-space: nowrap; text-align: center; font-family: monospace, sans-serif; letter-spacing: 1px;">${item.label}</div>`,
                      iconSize: [26, 26],
                      iconAnchor: [13, 13],
                    })}
                    interactive={false}
                  />
                ))}
              </Fragment>
            );
          })}
        {/* DF SENSOR MARKERS */}
        {dfSensorMarkers &&
          dfSensorMarkers.map((sensor) => {
            // Never hand Leaflet a position it cannot place.
            if (!Number.isFinite(sensor.latitude) || !Number.isFinite(sensor.longitude) || Math.abs(sensor.latitude) > 90 || Math.abs(sensor.longitude) > 180) return null;
            const isOnline = sensor.status === "ONLINE" || sensor.status === "CONNECTED";
            const markerColor = highlightedDfSensorId === sensor.id ? "#ff6b6b" : (isOnline ? "#22c55e" : "#94a3b8");
            return (
              <CircleMarker
                key={sensor.id}
                center={[sensor.latitude, sensor.longitude]}
                radius={highlightedDfSensorId === sensor.id ? 8 : 6}
                pathOptions={{
                  color: markerColor,
                  fillColor: markerColor,
                  fillOpacity: highlightedDfSensorId === sensor.id ? 0.8 : 0.5,
                  weight: highlightedDfSensorId === sensor.id ? 3 : 2,
                }}
                eventHandlers={{
                  click: () => {
                    if (onDfSensorClick) {
                      onDfSensorClick(sensor.id);
                    }
                  },
                }}
              >
                <Popup>
                  <div>
                    <strong>{sensor.name}</strong>
                    <br />
                    Status: {sensor.status || "UNKNOWN"}
                    {typeof sensor.power === "number" && Number.isFinite(sensor.power) && <><br />Power: {sensor.power.toFixed(1)} dBm</>}
                  </div>
                </Popup>
              </CircleMarker>
            );
          })}

        {/* ── PERSISTENT GEOFENCE POLYGONS (from backend, separate from tactical drawings) ── */}
        {geofencePolygons &&
          geofencePolygons.map((gf) => (
            <Polygon
              key={`geofence-${gf.id}`}
              positions={gf.positions}
              pathOptions={{
                color: gf.severity === "CRITICAL" ? "#ef4444" : gf.severity === "HIGH" ? "#f97316" : "#eab308",
                weight: 2.5,
                dashArray: "8 4",
                fillColor: gf.severity === "CRITICAL" ? "#ef4444" : gf.severity === "HIGH" ? "#f97316" : "#eab308",
                fillOpacity: 0.08,
              }}
            >
              <Popup>
                <div style={{ color: "#f8fafc", background: "rgba(15,23,42,0.95)", padding: 8, borderRadius: 6 }}>
                  <strong style={{ color: "#f97316" }}>{gf.name}</strong>
                  <br />
                  Type: {gf.zone_type} | Severity: {gf.severity}
                </div>
              </Popup>
            </Polygon>
          ))}
        {/* ── ELECTRIC FENCE PATH LINES ── */}
        {fencePaths &&
          fencePaths.map((fp) => {
            const isAlarm = fp.state === "alarm";
            const isSelected = selectedAssetId === fp.assetId;
            const isBlinking = blinkingAssetId === fp.assetId;
            const shouldBlink = isAlarm || isBlinking;

            const baseColor =
              fp.state === "alarm" ? "#ef4444"
                : fp.state === "armed" ? "#22c55e"
                  : fp.state === "offline" ? "#334155"
                    : "#64748b"; // disarmed (fence off) - dark grey

            const color = shouldBlink && !blinkOn ? "#7f1d1d" : baseColor;
            const opacity = shouldBlink && !blinkOn ? 0.35 : 1;

            return (
              <Polyline
                key={`fence-path-${fp.assetId}`}
                positions={fp.positions}
                pathOptions={{
                  color,
                  weight: isSelected ? 5 : 3,
                  opacity,
                }}
              >
                <Popup>
                  <div style={{ color: "#f8fafc", background: "rgba(15,23,42,0.95)", padding: 8, borderRadius: 6 }}>
                    <strong>Fence Path</strong>
                    <br />
                    State: {fp.state.toUpperCase()}
                  </div>
                </Popup>
              </Polyline>
            );
          })}

        {/* ── RADAR TRACKS (live drone positions from multi-radar) ── */}
        {(() => {
          return radarTracks
            .filter((t) => {
              if (!t) return false;
              if (!Number.isFinite(t.lat) || !Number.isFinite(t.lon)) {
                console.warn(`[TARGET_MAP_SKIP] target_id=${(t as any).displayId || (t as any).raw_id || t.id} reason=NON_FINITE_COORDS lat=${t.lat} lon=${t.lon}`);
                return false;
              }
              if (t.lat === 0 && t.lon === 0) {
                console.warn(`[TARGET_MAP_SKIP] target_id=${(t as any).displayId || (t as any).raw_id || t.id} reason=ZERO_COORDINATES`);
                return false;
              }
              if (t.lat < -90 || t.lat > 90 || t.lon < -180 || t.lon > 180) {
                console.warn(`[TARGET_MAP_SKIP] target_id=${(t as any).displayId || (t as any).raw_id || t.id} reason=OUT_OF_BOUNDS_COORDINATES lat=${t.lat} lon=${t.lon}`);
                return false;
              }
              if (t.status === "OUT_OF_RANGE") {
                console.log(`[TARGET_MAP_SKIP] target_id=${(t as any).displayId || (t as any).raw_id || t.id} reason=OUT_OF_RANGE`);
                return false;
              }
              const displayId = (t as any).displayId || (t as any).raw_id || t.id;
              const rangeVal = t.distance !== undefined ? t.distance : (t as any).range_km;
              console.log(`[TARGET_MAP_RENDER] target_id=${displayId} lat=${t.lat} lon=${t.lon} range=${rangeVal}km status=${t.status || "TRACKING"}`);
              return true;
            })
            .map((track) => {
              const threat = (track.threatLevel ?? "LOW").toUpperCase();
              const radarId = (track as any).radarId ?? "RADAR_1";
              const radarName = (track as any).radarName ?? radarId;
              const displayId = (track as any).displayId || (track as any).raw_id || track.id;
              const color =
                threat === "CRITICAL" ? "#ef4444"
                  : threat === "HIGH" ? "#f97316"
                    : threat === "MEDIUM" ? "#eab308"
                      : RADAR_COLORS[radarId] ?? "#00e5ff";

              const rangeDisplay = track.distance !== undefined
                ? `${Number(track.distance).toFixed(2)} km`
                : (track as any).range_km !== undefined
                  ? `${Number((track as any).range_km).toFixed(2)} km`
                  : (track as any).distance_m !== undefined
                    ? `${(Number((track as any).distance_m) / 1000).toFixed(2)} km`
                    : "N/A";

              const bearingDisplay = track.doa !== undefined
                ? `${Number(track.doa).toFixed(1)}°`
                : (track as any).azimuth_deg !== undefined
                  ? `${Number((track as any).azimuth_deg).toFixed(1)}°`
                  : track.heading !== undefined
                    ? `${Number(track.heading).toFixed(1)}°`
                    : "0.0°";

              const classificationDisplay = typeof track.classification === "object"
                ? (track.classification?.signalType ?? "DRONE")
                : String(track.classification ?? (track as any).drone_type ?? "DRONE");

              // Heading line endpoint
              const headingRad = (((track.heading ?? (track as any).azimuth_deg ?? track.doa ?? 0) - 90) * Math.PI) / 180;
              const lineEnd: [number, number] = [
                track.lat + Math.cos(headingRad) * 0.0001,
                track.lon + Math.sin(headingRad) * 0.0001,
              ];

              // Trail — duration window
              const rawPath = (track.path as unknown as [number, number, number][]) ?? [];
              const nowCheck = Date.now();
              const trailPositions: [number, number][] = radarTrailDurationMs === 0
                ? []
                : rawPath
                  .filter(([, , ts]) => {
                    const age = nowCheck - ts;
                    return age >= 0 && age <= radarTrailDurationMs;
                  })
                  .map(([lat, lon]) => [lat, lon] as [number, number]);

              return (
                <Fragment key={`radar-track-${track.id}`}>
                  <Marker
                    position={[track.lat, track.lon]}
                    icon={L.divIcon({
                      className: "",
                      html: `<svg width="40" height="40" viewBox="0 0 40 40" style="overflow:visible">
                        <path d="M4 12 V4 H12" stroke="${color}" stroke-width="2.5" fill="none"/>
                        <path d="M28 4 H36 V12" stroke="${color}" stroke-width="2.5" fill="none"/>
                        <path d="M36 28 V36 H28" stroke="${color}" stroke-width="2.5" fill="none"/>
                        <path d="M12 36 H4 V28" stroke="${color}" stroke-width="2.5" fill="none"/>
                      </svg>`,
                      iconSize: [40, 40],
                      iconAnchor: [20, 20],
                    })}
                    interactive={false}
                  />

                  <CircleMarker
                    center={[track.lat, track.lon]}
                    radius={7}
                    pathOptions={{
                      color,
                      fillColor: color,
                      fillOpacity: 0.85,
                      weight: 2,
                    }}
                  >
                    <Popup>
                      <div style={{
                        minWidth: 190,
                        color: "#f8fafc",
                        background: "rgba(15,23,42,0.96)",
                        padding: "10px 12px",
                        borderRadius: 8,
                        border: `1px solid ${color}55`,
                        fontFamily: "'Inter', sans-serif",
                      }}>
                        <div style={{ fontWeight: 800, color, marginBottom: 6, fontSize: 13, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span>{displayId}</span>
                          <span style={{ fontSize: 10, padding: "2px 6px", borderRadius: 4, background: `${color}25`, color }}>{track.status ?? "TRACKING"}</span>
                        </div>
                        <div style={{ fontSize: 11, marginBottom: 2 }}><strong>Radar:</strong> {radarName}</div>
                        <div style={{ fontSize: 11, marginBottom: 2 }}><strong>Classification:</strong> {classificationDisplay}</div>
                        <div style={{ fontSize: 11, marginBottom: 2 }}><strong>Range:</strong> {rangeDisplay}</div>
                        <div style={{ fontSize: 11, marginBottom: 2 }}><strong>Bearing:</strong> {bearingDisplay}</div>
                        <div style={{ fontSize: 11, marginBottom: 2 }}><strong>Altitude:</strong> {track.altitude?.toFixed(0) ?? 0} m</div>
                        <div style={{ fontSize: 11, marginBottom: 2 }}><strong>Speed:</strong> {track.speed?.toFixed(1) ?? 0} km/h</div>
                        <div style={{ fontSize: 11, marginBottom: 2 }}><strong>Threat:</strong> {threat}</div>
                        <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 4, fontFamily: "'Roboto Mono', monospace" }}>
                          {track.lat.toFixed(5)}, {track.lon.toFixed(5)}
                        </div>
                      </div>
                    </Popup>
                  </CircleMarker>

                  {/* Heading indicator */}
                  <Polyline
                    positions={[[track.lat, track.lon], lineEnd]}
                    pathOptions={{ color, weight: 2, opacity: 0.8 }}
                  />

                  {/* Trail — dashed fading path, duration-limited */}
                  {trailPositions.length >= 1 && (
                    <Polyline
                      positions={trailPositions}
                      pathOptions={{
                        color: "#ff4444",
                        weight: 1,
                        opacity: 50,
                        dashArray: "4 3",
                      }}
                    />
                  )}
                </Fragment>
              );
            });
        })()}

        {children}
      </MapContainer>

      {/* {activeLocationKey && alertPopupScreenPos && (() => {
        const entry = topAlertByLocation.get(activeLocationKey);
        if (!entry) return null;
        const { locationAlerts } = entry;
        const visibleAlerts = locationAlerts.filter(a => openPopupAlertIds.has(a.id));
        return (
          // <div style={{
          //   position: "absolute",
          //   left: alertPopupScreenPos.x + 16,
          //   top: alertPopupScreenPos.y - visibleAlerts.length * 20,
          //   zIndex: 2000,
          //   display: "flex",
          //   flexDirection: "column",
          //   gap: 6,
          //   pointerEvents: "auto",
          // }}>
          <div style={{
            position: "absolute",
            left: alertPopupScreenPos.x + 16,
            top: Math.min(
              alertPopupScreenPos.y - visibleAlerts.length * 20,
              window.innerHeight - 420
            ),
            zIndex: 2000,
            display: "flex",
            flexDirection: "column",
            gap: 6,
            pointerEvents: "auto",
            maxHeight: "70vh",
            overflowY: "auto",
            overflowX: "visible",
            paddingRight: 4,
          }}>
            {visibleAlerts.map((alert) => {
              const c =
                String(alert.severity).toUpperCase() === "CRITICAL" ? "#ef4444"
                : String(alert.severity).toUpperCase() === "HIGH" ? "#f97316"
                : String(alert.severity).toUpperCase() === "MEDIUM" ? "#eab308"
                : String(alert.severity).toUpperCase() === "LOW" ? "#84cc16"
                : "#94a3b8";
              return (
                <div key={alert.id} style={{
                  minWidth: 200,
                  background: "rgba(15,23,42,0.97)",
                  border: `1px solid ${c}66`,
                  borderRadius: 10,
                  padding: "10px 12px",
                  color: "#f8fafc",
                  fontSize: 12,
                  position: "relative",
                }}>
                  <button
                    onClick={() => setOpenPopupAlertIds(prev => {
                      const next = new Set(prev);
                      next.delete(alert.id);
                      if (next.size === 0) {
                        setActiveLocationKey(null);
                        setAlertPopupScreenPos(null);
                      }
                      return next;
                    })}
                    style={{
                      position: "absolute", top: 6, right: 8,
                      background: "none", border: "none",
                      color: "#64748b", cursor: "pointer", fontSize: 14,
                    }}
                  >✕</button>
                  <div style={{ fontWeight: 700, color: c, marginBottom: 6 }}>
                    {alert.alert_name ?? "ALERT"}
                  </div>
                  <div>Severity: {alert.severity}</div>
                  <div>Status: {alert.status}</div>
                  <div>Type: {alert.alert_type}</div>
                  <div>Lat: {Number(alert.latitude).toFixed(5)}</div>
                  <div>Lon: {Number(alert.longitude).toFixed(5)}</div>
                </div>
              );
            })}
          </div>
        );
      })()} */}
      {activeLocationKey && alertPopupScreenPos && (() => {
        const entry = topAlertByLocation.get(activeLocationKey);
        if (!entry) return null;
        const { locationAlerts } = entry;
        const visibleAlerts = locationAlerts.filter(a => openPopupAlertIds.has(a.id));
        // const [topAlertId, setTopAlertId] = useState<string | null>
        (
          visibleAlerts[0]?.id ?? null
        );
        return (
          <div style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 2000 }}>
            {visibleAlerts.map((alert, index) => {
              const c =
                String(alert.severity).toUpperCase() === "CRITICAL" ? "#ef4444"
                  : String(alert.severity).toUpperCase() === "HIGH" ? "#f97316"
                    : String(alert.severity).toUpperCase() === "MEDIUM" ? "#eab308"
                      : String(alert.severity).toUpperCase() === "LOW" ? "#84cc16"
                        : "#94a3b8";
              const isTop = topAlertId === alert.id;
              const offset = index * 22;
              return (
                <div
                  key={alert.id}
                  onClick={() => setTopAlertId(alert.id)}
                  style={{
                    position: "absolute",
                    left: alertPopupScreenPos.x + 16 + offset,
                    top: alertPopupScreenPos.y - 180 + offset,
                    width: 210,
                    background: "rgba(15,23,42,0.97)",
                    border: `1px solid ${c}66`,
                    borderRadius: 10,
                    padding: "10px 12px",
                    color: "#f8fafc",
                    fontSize: 12,
                    pointerEvents: "auto",
                    zIndex: isTop ? 100 : (visibleAlerts.length - index),
                    cursor: isTop ? "default" : "pointer",
                    userSelect: "none",
                    boxShadow: isTop ? `0 0 0 1px ${c}` : "none",
                  }}
                >
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenPopupAlertIds(prev => {
                        const next = new Set(prev);
                        next.delete(alert.id);
                        if (next.size === 0) {
                          setActiveLocationKey(null);
                          setAlertPopupScreenPos(null);
                        }
                        return next;
                      });
                    }}
                    style={{
                      position: "absolute", top: 6, right: 8,
                      background: "none", border: "none",
                      color: "#64748b", cursor: "pointer", fontSize: 14,
                    }}
                  >✕</button>
                  <div style={{ fontWeight: 700, color: c, marginBottom: 6 }}>
                    {alert.alert_name ?? "ALERT"}
                  </div>
                  {/* {isTop && ( */}
                  <>
                    {/* <div>Severity: {alert.severity}</div>
                      <div>Status: {alert.status}</div> */}
                    <div>Severity: {displaySeverity(String(alert.severity ?? ""))}</div>
                    <div>Status: {displayStatus(String(alert.status ?? ""))}</div>
                    <div>Type: {displayAlertType(String(alert.alert_type ?? ""))}</div>
                    <div>Lat: {Number(alert.latitude).toFixed(5)}</div>
                    <div>Lon: {Number(alert.longitude).toFixed(5)}</div>
                    <div>Created: {displayCreatedAt(String(alert.created_at ?? ""))}</div>
                  </>
                  {/* )} */}
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* Top-Right Toolbar Toggle (+ / -) */}
      {!hideToolbar && (
        <button
          type="button"
          title={showMapToolbar ? "Hide Toolbar (−)" : "Show Toolbar (+)"}
          onClick={() => {
            setShowMapToolbar((prev) => {
              const next = !prev;
              if (!isolatedPreferences) {
                try {
                  localStorage.setItem("ui.operator.map.showToolbar", String(next));
                } catch { }
              }
              return next;
            });
          }}
          style={{
            position: "absolute",
            top: 16,
            right: 16,
            zIndex: 1000,
            width: 36,
            height: 36,
            borderRadius: "10px",
            background: "rgba(15, 23, 42, 0.8)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            border: "1px solid rgba(56, 189, 248, 0.35)",
            boxShadow: "0 10px 25px rgba(0,0,0,0.35)",
            color: "#38bdf8",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transition: "all 0.2s ease",
          }}
        >
          {showMapToolbar ? <Minus size={18} strokeWidth={2.5} /> : <Plus size={18} strokeWidth={2.5} />}
        </button>
      )}

      {/* --- TACTICAL GLASS TOOLBAR (TOP HORIZONTAL) --- */}
      {!hideToolbar && showMapToolbar && (
        <div
          style={{
            position: "absolute",
            left: toolbarPos.x,
            top: toolbarPos.y,
            // Embedded maps: wrap inside the map and leave room for the +/- toggle at top-right.
            maxWidth: isolatedPreferences ? "calc(100% - 72px)" : undefined,
            zIndex: 1000,
            display: "flex",
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
            padding: "8px 12px",
            borderRadius: "16px",
            background: "rgba(15, 23, 42, 0.7)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            border: `1px solid ${isDraggingToolbar ? "#38bdf8" : "rgba(56, 189, 248, 0.3)"}`,
            boxShadow: isDraggingToolbar
              ? "0 15px 35px rgba(0,0,0,0.5), 0 0 15px rgba(56, 189, 248, 0.3)"
              : "0 10px 25px rgba(0,0,0,0.3)",
            userSelect: isDraggingToolbar ? "none" : "auto",
            transition: isDraggingToolbar ? "none" : "box-shadow 0.2s, border-color 0.2s",
          }}
        >
          {/* Drag Handle */}
          <div
            onMouseDown={handleToolbarDragStart}
            title="Drag to move toolbar on map"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: isDraggingToolbar ? "grabbing" : "grab",
              padding: "0 2px",
              color: isDraggingToolbar ? "#38bdf8" : "rgba(255,255,255,0.4)",
              userSelect: "none",
              touchAction: "none",
            }}
          >
            <GripVertical size={18} strokeWidth={2} />
          </div>

          {[
            {
              icon: Save,
              title: "Save View",
              onClick: handleSaveCurrentView,
              active: !!savedView,
            },
            {
              icon: RotateCcw,
              title: "Reset View",
              onClick: () => setResetCounter((c) => c + 1),
            },
            {
              icon: Crosshair,
              title: "Assets",
              onClick: () => setShowAssets(!showAssets),
              active: showAssets,
              color: "#38bdf8",
            },
            {
              icon: Ruler,
              title: showRangeOverlays ? "Hide Ranges" : "Show Ranges",
              onClick: () => setShowRangeOverlays(!showRangeOverlays),
              active: showRangeOverlays,
              color: "#38bdf8",
            },
            {
              icon: Radio,
              title: "Signals",
              onClick: () => setShowSignals(!showSignals),
              active: showSignals,
              color: "#38bdf8",
            },
            {
              icon: GitBranch,
              title: showTriangulationOverlay ? "Hide Triangulation" : "Show Triangulation",
              onClick: () => setShowTriangulationOverlay(!showTriangulationOverlay),
              active: showTriangulationOverlay,
              color: "#22c55e",
            },
            {
              icon: MessageSquare,
              title: showLobCards ? "Hide Intersection Info Cards" : "Show Intersection Info Cards",
              onClick: () => setShowLobCards(!showLobCards),
              active: showLobCards,
              color: "#f97316",
            },
            {
              icon: AlertTriangle,
              title: "Alerts",
              onClick: () => {
                setShowAlerts(true);
                setHighlightedAssetId(null);
                setIsAlertDropdownOpen(!isAlertDropdownOpen);
              },
              active: showAlerts,
              color: "#fb7185",
            },
            {
              icon: showNodeLabels ? EyeOff : Eye,
              title: showNodeLabels ? "Hide Shape Labels" : "Show Shape Labels",
              onClick: () => setShowNodeLabels(!showNodeLabels),
              active: showNodeLabels,
            },
            {
              icon: Palette,
              title: "Colors",
              onClick: () => setShowColorPanel(!showColorPanel),
              active: showColorPanel,
            },
          ]
            .filter((btn) => {
              // Save View writes the shared saved-view key used by other pages.
              if (isolatedPreferences && btn.icon === Save) return false;
              // Asset/range/signal/triangulation/alert/label/colour toggles only
              // apply to MapView's own data layers.
              if (
                disableDataLayers &&
                [Crosshair, Ruler, Radio, GitBranch, AlertTriangle, Eye, EyeOff, Palette].includes(btn.icon as any)
              ) return false;
              return true;
            })
            .map((btn, idx) => (
            <button
              key={idx}
              type="button"
              title={btn.title}
              onClick={btn.onClick}
              style={{
                width: 36,
                height: 36,
                borderRadius: "8px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: btn.active
                  ? "rgba(56, 189, 248, 0.2)"
                  : "rgba(255,255,255,0.05)",
                border: `1px solid ${btn.active ? "#38bdf8" : "rgba(255,255,255,0.1)"}`,
                color: btn.color || "#f8fafc",
                transition: "all 0.2s",
              }}
            >
              <btn.icon size={16} strokeWidth={2.2} />
            </button>
          ))}

          {/* Map Layers button with anchored dropdown below */}
          <div style={{ position: "relative" }}>
            <button
              type="button"
              title="Map Layers"
              onClick={() => setShowBaseMapSelector(!showBaseMapSelector)}
              style={{
                width: 36,
                height: 36,
                borderRadius: "8px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: showBaseMapSelector
                  ? "rgba(56, 189, 248, 0.2)"
                  : "rgba(255,255,255,0.05)",
                border: `1px solid ${showBaseMapSelector ? "#38bdf8" : "rgba(255,255,255,0.1)"}`,
                color: showBaseMapSelector ? "#38bdf8" : "#f8fafc",
                transition: "all 0.2s",
              }}
            >
              <Layers size={16} strokeWidth={2.2} />
            </button>

            {showBaseMapSelector && (
              <div
                style={{
                  position: "absolute",
                  left: "50%",
                  transform: "translateX(-50%)",
                  top: "calc(100% + 8px)",
                  zIndex: 1100,
                  minWidth: 170,
                  background: "rgba(15, 23, 42, 0.95)",
                  backdropFilter: "blur(14px)",
                  padding: "6px",
                  borderRadius: "10px",
                  border: "1px solid rgba(56, 189, 248, 0.4)",
                  boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    color: "#38bdf8",
                    padding: "4px 8px 2px",
                    letterSpacing: "0.5px",
                  }}
                >
                  Base Map
                </div>
                {availableBaseMaps.map((opt) => {
                  const isSelected = baseMapId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        handleBaseMapSelectionChange(opt.id);
                        setShowBaseMapSelector(false);
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "6px 10px",
                        borderRadius: "6px",
                        background: isSelected ? "rgba(56, 189, 248, 0.2)" : "transparent",
                        border: isSelected ? "1px solid rgba(56, 189, 248, 0.4)" : "1px solid transparent",
                        color: isSelected ? "#38bdf8" : "#f1f5f9",
                        fontSize: "12px",
                        fontWeight: isSelected ? 600 : 400,
                        cursor: "pointer",
                        textAlign: "left",
                        whiteSpace: "nowrap",
                        transition: "all 0.15s ease",
                      }}
                      onMouseEnter={(e) => {
                        if (!isSelected) e.currentTarget.style.background = "rgba(255, 255, 255, 0.08)";
                      }}
                      onMouseLeave={(e) => {
                        if (!isSelected) e.currentTarget.style.background = "transparent";
                      }}
                    >
                      <span>{opt.label || opt.id}</span>
                      {isSelected && <span style={{ color: "#38bdf8", fontSize: "11px", marginLeft: 8 }}>✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Separator */}
          <div
            style={{
              width: 1,
              height: 28,
              background: "rgba(255,255,255,0.15)",
              margin: "0 2px",
              alignSelf: "center",
            }}
          />

          {/* Radar Trail Duration Control */}
          {!disableDataLayers && <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              height: 36,
              padding: "0 8px 0 10px",
              borderRadius: "8px",
              background: radarTrailDurationMs > 0 ? "rgba(56, 189, 248, 0.15)" : "rgba(255,255,255,0.05)",
              border: `1px solid ${radarTrailDurationMs > 0 ? "rgba(56, 189, 248, 0.4)" : "rgba(255,255,255,0.1)"}`,
              transition: "all 0.2s",
            }}
            title="Track Trail Duration"
          >
            <Route size={16} strokeWidth={2.2} color={radarTrailDurationMs > 0 ? "#38bdf8" : "#94a3b8"} />
            <span style={{ fontSize: 11, fontWeight: 600, color: radarTrailDurationMs > 0 ? "#e0f2fe" : "#94a3b8", whiteSpace: "nowrap" }}>
              Trail:
            </span>
            <select
              value={radarTrailDurationMs}
              onChange={(e) => setRadarTrailDurationMs(Number(e.target.value))}
              style={{
                background: "rgba(15, 23, 42, 0.85)",
                color: "#f8fafc",
                border: "1px solid rgba(56, 189, 248, 0.3)",
                borderRadius: 6,
                padding: "2px 6px",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
                outline: "none",
              }}
            >
              <option value={15000} style={{ background: "#0f172a", color: "#f8fafc" }}>15s</option>
              <option value={30000} style={{ background: "#0f172a", color: "#f8fafc" }}>30s</option>
              <option value={60000} style={{ background: "#0f172a", color: "#f8fafc" }}>60s</option>
              <option value={0} style={{ background: "#0f172a", color: "#94a3b8" }}>Off</option>
            </select>
          </div>}

          {/* Separator (only needed after the trail control) */}
          {!disableDataLayers && <div
            style={{
              width: 1,
              height: 28,
              background: "rgba(255,255,255,0.15)",
              margin: "0 2px",
              alignSelf: "center",
            }}
          />}

          {/* Zoom buttons */}
          {[
            {
              icon: ZoomIn,
              title: "Zoom In",
              onClick: () => mapRef.current?.zoomIn(),
            },
            {
              icon: ZoomOut,
              title: "Zoom Out",
              onClick: () => mapRef.current?.zoomOut(),
            },
          ].map((btn, idx) => (
            <button
              key={`zoom-${idx}`}
              type="button"
              title={btn.title}
              onClick={btn.onClick}
              style={{
                width: 36,
                height: 36,
                borderRadius: "8px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.1)",
                color: "#f8fafc",
                transition: "all 0.2s",
              }}
            >
              <btn.icon size={16} strokeWidth={2.2} />
            </button>
          ))}

          {/* Separator */}
          <div
            style={{
              width: 1,
              height: 28,
              background: "rgba(255,255,255,0.15)",
              margin: "0 2px",
              alignSelf: "center",
            }}
          />

          {/* Draw tool buttons */}
          {[
            { icon: Spline, title: "Draw Line", tool: "polyline" },
            { icon: Pentagon, title: "Draw Polygon", tool: "polygon" },
            { icon: CircleIcon, title: "Draw Circle", tool: "circle" },
            { icon: MapPin, title: "Place Marker", tool: "marker" },
            { icon: Edit2, title: "Edit Shapes", tool: "edit" },
            { icon: Trash2, title: "Delete Shapes", tool: "delete" },
          ].filter(() => !externalDrawing).map(({ icon: Icon, title, tool }) => (
            <button
              key={tool}
              type="button"
              title={title}
              onClick={() => handleDrawTool(tool)}
              style={{
                width: 36,
                height: 36,
                borderRadius: "8px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background:
                  activeTool === tool
                    ? "rgba(56, 189, 248, 0.2)"
                    : "rgba(255,255,255,0.05)",
                border: `1px solid ${activeTool === tool ? "#38bdf8" : "rgba(255,255,255,0.1)"}`,
                color: activeTool === tool ? "#38bdf8" : "#f8fafc",
                transition: "all 0.2s",
              }}
            >
              <Icon size={16} strokeWidth={2.2} />
            </button>
          ))}

          {/* Separator before fullscreen button */}
          <div
            style={{
              width: 1,
              height: 28,
              background: "rgba(255,255,255,0.15)",
              margin: "0 2px",
              alignSelf: "center",
            }}
          />

          {/* Fullscreen toggle */}
          <button
            type="button"
            title={isFs ? "Exit fullscreen (ESC)" : "Enter fullscreen"}
            onClick={toggleFullscreen}
            style={{
              width: 36,
              height: 36,
              borderRadius: "8px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: isFs ? "rgba(56, 189, 248, 0.2)" : "rgba(255,255,255,0.05)",
              border: `1px solid ${isFs ? "#38bdf8" : "rgba(255,255,255,0.1)"}`,
              color: isFs ? "#38bdf8" : "#f8fafc",
              transition: "all 0.2s",
            }}
          >
            {isFs ? <Minimize2 size={16} strokeWidth={2.2} /> : <Maximize2 size={16} strokeWidth={2.2} />}
          </button>
        </div>
      )}

      {showColorPanel && (
        <div
          style={{
            position: "absolute",
            left: 16,
            top: 80,
            zIndex: 1100,
            width: 260,
            maxHeight: 380,
            overflowY: "auto",
            borderRadius: 12,
            padding: 12,
            background: "rgba(15, 23, 42, 0.92)",
            border: "1px solid rgba(56, 189, 248, 0.35)",
            boxShadow: "0 10px 25px rgba(0,0,0,0.35)",
            display: "grid",
            gap: 10,
          }}
        >
          <div style={{ color: "#f8fafc", fontWeight: 700, fontSize: 13 }}>
            Map Colors
          </div>
          <div style={{ color: "#94a3b8", fontSize: 11 }}>Shape Colors</div>
          {[
            {
              label: "Polygon",
              value: polygonColor,
              onChange: setPolygonColor,
            },
            {
              label: "Polyline",
              value: polylineColor,
              onChange: setPolylineColor,
            },
            { label: "Circle", value: circleColor, onChange: setCircleColor },
            {
              label: "Jammer Ring",
              value: jammerRangeColor,
              onChange: setJammerRangeColor,
            },
            {
              label: "DF Ring",
              value: dfRangeColor,
              onChange: setDfRangeColor,
            },
          ].map((entry) => (
            <label
              key={entry.label}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                color: "#e2e8f0",
                fontSize: 12,
              }}
            >
              <span>{entry.label}</span>
              <input
                type="color"
                value={entry.value}
                onChange={(event) => entry.onChange(event.target.value)}
                style={{
                  width: 28,
                  height: 20,
                  border: "none",
                  padding: 0,
                  background: "transparent",
                  cursor: "pointer",
                }}
              />
            </label>
          ))}

          <div style={{ color: "#94a3b8", fontSize: 11, marginTop: 4 }}>
            Asset Icon Colors
          </div>
          {assetTypeLegend.map(([typeKey, settings]) => (
            <label
              key={typeKey}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                color: "#e2e8f0",
                fontSize: 12,
              }}
            >
              <span>{settings.label}</span>
              <input
                type="color"
                value={settings.markerColor}
                onChange={(event) => {
                  const nextColor = event.target.value;
                  setAssetIconColorOverrides((current) => ({
                    ...current,
                    [typeKey]: nextColor,
                  }));
                }}
                style={{
                  width: 28,
                  height: 20,
                  border: "none",
                  padding: 0,
                  background: "transparent",
                  cursor: "pointer",
                }}
              />
            </label>
          ))}
        </div>
      )}

      {/* --- FLOATING STATUS BAR (BOTTOM LEFT) --- */}
      <div
        style={{
          position: "absolute",
          left: 92,
          bottom: 20,
          zIndex: 1000,
          display: "flex",
          gap: "10px",
          alignItems: "flex-end",
        }}
      >
        {/* Glass Coordinates */}
        {mousePosition && (
          <div
            style={{
              background: "rgba(15, 23, 42, 0.8)",
              backdropFilter: "blur(8px)",
              border: "1px solid rgba(56, 189, 248, 0.4)",
              padding: "6px 12px",
              borderRadius: "8px",
              color: "#38bdf8",
              fontSize: "11px",
              fontFamily: "monospace",
              letterSpacing: "0.5px",
            }}
          >
            LAT: {mousePosition[0].toFixed(6)} | LON:{" "}
            {mousePosition[1].toFixed(6)}
          </div>
        )}
      </div>

      {/* ── DF INFORMATION FLOATING PANEL (BOTTOM-RIGHT ABOVE COMPASS) ── */}
      {directionFinderAssets && directionFinderAssets.length > 0 && (
        !isDfInfoPinned && !isDfInfoHovered && !isDfInfoExpanded ? (
          /* Minimized Docked Pill */
          <div
            style={{
              position: "absolute",
              right: "clamp(10px, 1.8vw, 24px)",
              bottom: "calc(clamp(10px, 2.2vh, 24px) + clamp(48px, 5.5vw, 64px) + 14px)",
              zIndex: 1000,
              display: "flex",
              alignItems: "center",
              gap: "8px",
              background: "rgba(11, 26, 46, 0.92)",
              backdropFilter: "blur(10px)",
              WebkitBackdropFilter: "blur(10px)",
              border: "1px solid rgba(0, 229, 255, 0.35)",
              borderRadius: "20px",
              padding: "6px 12px",
              boxShadow: "0 8px 24px rgba(0, 0, 0, 0.4), 0 0 12px rgba(0, 229, 255, 0.2)",
              cursor: "pointer",
              color: "#d7f3ff",
              fontSize: "11px",
              fontWeight: 700,
              letterSpacing: "0.5px",
              textTransform: "uppercase",
              transition: "all 0.2s ease",
              userSelect: "none",
            }}
            onClick={() => setIsDfInfoExpanded(true)}
            onMouseEnter={() => setIsDfInfoHovered(true)}
            title="Click or hover to expand DF Information"
          >
            <span
              style={{
                width: "7px",
                height: "7px",
                borderRadius: "50%",
                background: "#00ff9c",
                boxShadow: "0 0 8px #00ff9c",
              }}
            />
            <span>DF Info ({directionFinderAssets.length})</span>
            <button
              type="button"
              title="Pin DF Information open"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleDfInfoPin();
              }}
              style={{
                background: "rgba(0, 229, 255, 0.15)",
                border: "1px solid rgba(0, 229, 255, 0.35)",
                borderRadius: "6px",
                color: "#00e5ff",
                cursor: "pointer",
                padding: "3px 6px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginLeft: "4px",
                transition: "all 0.15s ease",
              }}
            >
              <Pin size={12} />
            </button>
          </div>
        ) : (
          /* Full Expanded Floating Panel */
          <div
            onMouseEnter={() => setIsDfInfoHovered(true)}
            onMouseLeave={() => {
              setIsDfInfoHovered(false);
              if (!isDfInfoPinned) {
                setIsDfInfoExpanded(false);
              }
            }}
            style={{
              position: "absolute",
              right: "clamp(10px, 1.8vw, 24px)",
              bottom: "calc(clamp(10px, 2.2vh, 24px) + clamp(48px, 5.5vw, 64px) + 14px)",
              width: "clamp(280px, 22vw, 320px)",
              maxHeight: "clamp(260px, 45vh, 420px)",
              background: "rgba(11, 26, 46, 0.92)",
              backdropFilter: "blur(12px)",
              WebkitBackdropFilter: "blur(12px)",
              border: "1px solid rgba(0, 229, 255, 0.3)",
              borderRadius: "10px",
              boxShadow: "0 8px 32px rgba(0, 0, 0, 0.5), 0 0 20px rgba(0, 229, 255, 0.15)",
              padding: "10px 12px",
              zIndex: 1000,
              color: "#d7f3ff",
              fontFamily: "system-ui, -apple-system, sans-serif",
              fontSize: "12px",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
              pointerEvents: "auto",
              overflow: "hidden",
              transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
            }}
          >
            {/* Panel Title Header */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                borderBottom: "1px solid rgba(0, 229, 255, 0.18)",
                paddingBottom: "6px",
              }}
            >
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 800,
                  letterSpacing: "0.8px",
                  textTransform: "uppercase",
                  color: "#00e5ff",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <span
                  style={{
                    width: "6px",
                    height: "6px",
                    borderRadius: "50%",
                    background: "#00ff9c",
                    boxShadow: "0 0 6px #00ff9c",
                  }}
                />
                DF Information
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span
                  style={{
                    fontSize: "10px",
                    color: "#7fb3d5",
                    fontWeight: 600,
                    background: "rgba(0, 229, 255, 0.1)",
                    padding: "1px 6px",
                    borderRadius: "10px",
                    border: "1px solid rgba(0, 229, 255, 0.2)",
                  }}
                >
                  {directionFinderAssets.length} ACTIVE
                </span>
                <button
                  type="button"
                  onClick={handleToggleDfInfoPin}
                  aria-label={isDfInfoPinned ? "Unpin DF Information" : "Pin DF Information"}
                  title={isDfInfoPinned ? "Unpin DF Information — auto-collapse when mouse leaves" : "Pin DF Information open"}
                  style={{
                    width: 24,
                    height: 24,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 6,
                    border: isDfInfoPinned
                      ? "1px solid rgba(0, 229, 255, 0.5)"
                      : "1px solid rgba(255, 255, 255, 0.15)",
                    background: isDfInfoPinned
                      ? "rgba(0, 229, 255, 0.2)"
                      : "rgba(255, 255, 255, 0.05)",
                    color: isDfInfoPinned ? "#00e5ff" : "#94a3b8",
                    cursor: "pointer",
                    transition: "all 0.18s ease",
                    padding: 0,
                  }}
                >
                  {isDfInfoPinned ? <PinOff size={13} /> : <Pin size={13} />}
                </button>
              </div>
            </div>

            {/* Scrollable Container for both sections */}
            <div
              style={{
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
                paddingRight: "2px",
              }}
            >
              {/* SECTION 1 — Active Direction Finders */}
              <div>
                <div
                  style={{
                    fontSize: "10.5px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    color: "#a5f3fc",
                    marginBottom: "6px",
                    letterSpacing: "0.5px",
                  }}
                >
                  Active Direction Finders
                </div>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  {directionFinderAssets.map((asset, idx) => {
                    const name = asset.name || asset.id || `DF ${idx + 1}`;
                    const lat = typeof asset.latitude === "number" ? asset.latitude.toFixed(5) : "N/A";
                    const lon = typeof asset.longitude === "number" ? asset.longitude.toFixed(5) : "N/A";
                    const isHighlighted = highlightedAssetId === asset.id;
                    return (
                      <div
                        key={asset.id || `df-asset-${idx}`}
                        onClick={() => {
                          if (typeof asset.latitude === "number" && typeof asset.longitude === "number") {
                            mapRef.current?.flyTo([asset.latitude, asset.longitude], Math.max(mapZoom, 14), { duration: 0.8 });
                            setHighlightedAssetId(asset.id);
                          }
                        }}
                        style={{
                          background: isHighlighted ? "rgba(0, 229, 255, 0.18)" : "rgba(5, 13, 22, 0.6)",
                          border: isHighlighted ? "1px solid rgba(0, 229, 255, 0.6)" : "1px solid rgba(255, 255, 255, 0.08)",
                          borderRadius: "6px",
                          padding: "6px 8px",
                          cursor: "pointer",
                          transition: "all 0.15s ease",
                        }}
                      >
                        <div
                          style={{
                            fontWeight: 700,
                            color: "#ffffff",
                            fontSize: "11.5px",
                            marginBottom: "3px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                          }}
                        >
                          <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                            <span style={{ color: "#00e5ff" }}>●</span> {name}
                          </span>
                          <button
                            type="button"
                            title="Locate / Focus DF on map"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (typeof asset.latitude === "number" && typeof asset.longitude === "number") {
                                mapRef.current?.flyTo([asset.latitude, asset.longitude], Math.max(mapZoom, 14), { duration: 0.8 });
                                setHighlightedAssetId(asset.id);
                              }
                            }}
                            style={{
                              background: "transparent",
                              border: "none",
                              color: "#38bdf8",
                              cursor: "pointer",
                              padding: "2px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <MapPin size={12} />
                          </button>
                        </div>
                        <div
                          style={{
                            fontFamily: "monospace, sans-serif",
                            fontSize: "11px",
                            color: "#7fb3d5",
                            lineHeight: "1.4",
                            display: "grid",
                            gridTemplateColumns: "auto 1fr",
                            columnGap: "8px",
                          }}
                        >
                          <span>Lat:</span>
                          <span style={{ color: "#d7f3ff" }}>{lat}</span>
                          <span>Lon:</span>
                          <span style={{ color: "#d7f3ff" }}>{lon}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* SECTION 2 — Intersections */}
              <div>
                <div
                  style={{
                    fontSize: "10.5px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    color: "#f59e0b",
                    marginBottom: "6px",
                    letterSpacing: "0.5px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <span>Intersections</span>
                  {panelIntersections && panelIntersections.length > 0 && (
                    <span
                      style={{
                        fontSize: "9px",
                        color: "#fde68a",
                        background: "rgba(245, 158, 11, 0.2)",
                        padding: "1px 5px",
                        borderRadius: "8px",
                      }}
                    >
                      {panelIntersections.length}
                    </span>
                  )}
                </div>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  {(!panelIntersections || panelIntersections.length === 0) ? (
                    <div
                      style={{
                        background: "rgba(5, 13, 22, 0.4)",
                        border: "1px dashed rgba(255, 255, 255, 0.1)",
                        borderRadius: "6px",
                        padding: "8px",
                        textAlign: "center",
                        color: "#7fb3d5",
                        fontStyle: "italic",
                        fontSize: "11px",
                      }}
                    >
                      No active intersections
                    </div>
                  ) : (
                    panelIntersections.map((intItem, idx) => (
                      <div
                        key={intItem.id || `panel-int-${idx}`}
                        onClick={() => {
                          mapRef.current?.flyTo([intItem.lat, intItem.lon], Math.max(mapZoom, 14), { duration: 0.8 });
                        }}
                        style={{
                          background: "rgba(5, 13, 22, 0.6)",
                          border: "1px solid rgba(245, 158, 11, 0.25)",
                          borderRadius: "6px",
                          padding: "6px 8px",
                          cursor: "pointer",
                          transition: "all 0.15s ease",
                        }}
                      >
                        <div
                          style={{
                            fontWeight: 700,
                            color: "#fde68a",
                            fontSize: "11px",
                            marginBottom: "4px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                            <span>Intersection</span>
                            <span style={{ color: "#94a3b8" }}>•</span>
                            <span style={{ color: "#ffffff", fontWeight: 800 }}>
                              {intItem.df1} ↔ {intItem.df2}
                            </span>
                          </div>
                          <button
                            type="button"
                            title="Locate intersection on map"
                            onClick={(e) => {
                              e.stopPropagation();
                              mapRef.current?.flyTo([intItem.lat, intItem.lon], Math.max(mapZoom, 14), { duration: 0.8 });
                            }}
                            style={{
                              background: "transparent",
                              border: "none",
                              color: "#f59e0b",
                              cursor: "pointer",
                              padding: "2px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <MapPin size={12} />
                          </button>
                        </div>
                        <div
                          style={{
                            fontFamily: "monospace, sans-serif",
                            fontSize: "11px",
                            color: "#7fb3d5",
                            lineHeight: "1.4",
                            display: "grid",
                            gridTemplateColumns: "auto 1fr",
                            columnGap: "8px",
                          }}
                        >
                          <span>Latitude:</span>
                          <span style={{ color: "#d7f3ff" }}>{intItem.lat.toFixed(6)}</span>
                          <span>Longitude:</span>
                          <span style={{ color: "#d7f3ff" }}>{intItem.lon.toFixed(6)}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* SECTION 3 — Triangulation */}
              <div>
                <div
                  style={{
                    fontSize: "10.5px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    color: "#f59e0b",
                    marginBottom: "6px",
                    letterSpacing: "0.5px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <span>Triangulation</span>
                  {backendTriangulationInfo.centroid && (
                    <span
                      style={{
                        fontSize: "9px",
                        color: "#fde68a",
                        background: "rgba(245, 158, 11, 0.2)",
                        padding: "1px 5px",
                        borderRadius: "8px",
                      }}
                    >
                      1
                    </span>
                  )}
                </div>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  {!backendTriangulationInfo.centroid ? (
                    <div
                      style={{
                        background: "rgba(5, 13, 22, 0.4)",
                        border: "1px dashed rgba(255, 255, 255, 0.1)",
                        borderRadius: "6px",
                        padding: "8px",
                        textAlign: "center",
                        color: "#7fb3d5",
                        fontStyle: "italic",
                        fontSize: "11px",
                      }}
                    >
                      No active triangulation
                    </div>
                  ) : (
                    <div
                      onClick={() => {
                        mapRef.current?.flyTo(
                          [backendTriangulationInfo.centroid!.lat, backendTriangulationInfo.centroid!.lon],
                          Math.max(mapZoom, 14),
                          { duration: 0.8 }
                        );
                      }}
                      style={{
                        background: "rgba(5, 13, 22, 0.6)",
                        border: "1px solid rgba(245, 158, 11, 0.25)",
                        borderRadius: "6px",
                        padding: "6px 8px",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      <div
                        style={{
                          fontWeight: 700,
                          color: "#fde68a",
                          fontSize: "11px",
                          marginBottom: "4px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                          <span>Triangulation</span>
                          {backendTriangulationInfo.stationChain && (
                            <>
                              <span style={{ color: "#94a3b8" }}>•</span>
                              <span style={{ color: "#ffffff", fontWeight: 800 }}>
                                {backendTriangulationInfo.stationChain}
                              </span>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          title="Locate triangulation on map"
                          onClick={(e) => {
                            e.stopPropagation();
                            mapRef.current?.flyTo(
                              [backendTriangulationInfo.centroid!.lat, backendTriangulationInfo.centroid!.lon],
                              Math.max(mapZoom, 14),
                              { duration: 0.8 }
                            );
                          }}
                          style={{
                            background: "transparent",
                            border: "none",
                            color: "#f59e0b",
                            cursor: "pointer",
                            padding: "2px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <MapPin size={12} />
                        </button>
                      </div>
                      <div
                        style={{
                          fontFamily: "monospace, sans-serif",
                          fontSize: "11px",
                          color: "#7fb3d5",
                          lineHeight: "1.4",
                          display: "grid",
                          gridTemplateColumns: "auto 1fr",
                          columnGap: "8px",
                        }}
                      >
                        <span>Latitude:</span>
                        <span style={{ color: "#d7f3ff" }}>
                          {backendTriangulationInfo.centroid.lat.toFixed(6)}
                        </span>
                        <span>Longitude:</span>
                        <span style={{ color: "#d7f3ff" }}>
                          {backendTriangulationInfo.centroid.lon.toFixed(6)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      )}

      {/* Page-supplied overlays (legend, summary, layer toggles) */}
      {overlay}

      {/* Compact Tactical Compass (BOTTOM RIGHT, RESOLUTION AWARE) */}
      <div
        style={{
          position: "absolute",
          right: "clamp(10px, 1.8vw, 24px)",
          bottom: compassBottom ?? "clamp(10px, 2.2vh, 24px)",
          zIndex: 1000,
        }}
      >
        <div
          style={{
            width: "clamp(48px, 5.5vw, 64px)",
            height: "clamp(48px, 5.5vw, 64px)",
            borderRadius: "50%",
            background: "rgba(15, 23, 42, 0.8)",
            border: "2px solid #38bdf8",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 0 15px rgba(56, 189, 248, 0.2)",
          }}
        >
          <svg width="72%" height="72%" viewBox="0 0 64 64">
            <circle
              cx="32"
              cy="32"
              r="28"
              fill="none"
              stroke="rgba(56, 189, 248, 0.2)"
              strokeWidth="1"
            />
            <path d="M32 10 L36 32 L32 35 L28 32 Z" fill="#ef4444" />
            <path d="M32 54 L28 32 L32 29 L36 32 Z" fill="#94a3b8" />
            <text
              x="32"
              y="16"
              textAnchor="middle"
              fontSize="9"
              fill="#ef4444"
              fontWeight="bold"
            >
              N
            </text>
          </svg>
        </div>
      </div>
      {/* <MapOverlaysPanel
        dfRangeColor={dfRangeColor}
        showTransparencySlider={showTransparencySlider}
        onToggleTransparencySlider={() =>
          setShowTransparencySlider((current) => !current)
        }
        jammerPopupAlpha={jammerPopupAlpha}
        onJammerPopupAlphaChange={setJammerPopupAlpha}
        showJammerColorPicker={showJammerColorPicker}
        onToggleJammerColorPicker={() =>
          setShowJammerColorPicker((current) => !current)
        }
        jammerRangeColor={jammerRangeColor}
        onJammerRangeColorChange={setJammerRangeColor}
        showDfColorPicker={showDfColorPicker}
        onToggleDfColorPicker={() =>
          setShowDfColorPicker((current) => !current)
        }
        onDfRangeColorChange={setDfRangeColor}
        showBaseMapSelector={showBaseMapSelector}
        onToggleBaseMapSelector={() =>
          setShowBaseMapSelector((current) => !current)
        }
        baseMapId={baseMapId}
        onBaseMapSelectionChange={handleBaseMapSelectionChange}
        isOfflineBaseMap={isOfflineBaseMap}
        baseMapTileErrors={baseMapTileErrors}
        autoOfflineFallbackActive={autoOfflineFallbackActive}
        navigatorOnline={
          typeof navigator !== "undefined" ? navigator.onLine : false
        }
        currentViewAvailable={Boolean(currentView)}
        onSaveCurrentView={handleSaveCurrentView}
        hasSavedView={Boolean(savedView)}
        onResetView={handleResetView}
        showAssets={showAssets}
        onToggleAssets={() => setShowAssets((current) => !current)}
        showSignals={showSignals}
        onToggleSignals={() => setShowSignals((current) => !current)}
        showHeatOverlay={showHeatOverlay}
        onToggleHeatOverlay={() => setShowHeatOverlay((current) => !current)}
        showTriangulationOverlay={showTriangulationOverlay}
        onToggleTriangulationOverlay={() =>
          setShowTriangulationOverlay((current) => !current)
        }
        showNodeLabels={showNodeLabels}
        onToggleNodeLabels={() => setShowNodeLabels((current) => !current)}
        showAlerts={showAlerts}
        onToggleAlerts={() => setShowAlerts((current) => !current)}
        activeDrawShape={activeDrawShape}
        activeShapeMenuTop={activeShapeMenuTop}
        activeShapeColor={activeShapeColor}
        activeShapeLabel={activeShapeLabel}
        onActiveShapeColorChange={handleActiveShapeColorChange}
        mousePosition={mousePosition}
        assetTypeLegend={assetTypeLegend}
        triangulationLegendEntries={triangulationLegendEntries}
        showAssetLegend={showAssetLegend}
        onToggleAssetLegend={() => setShowAssetLegend((current) => !current)}
      /> */}

    </div>
  );
}

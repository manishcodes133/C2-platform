import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
// import  {MapFlyTo} from "./mapFlyTo"

import MapFlyTo from "./MapFlyTo";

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
  MAX_JAMMER_POPUP_ALPHA,
  MIN_JAMMER_POPUP_ALPHA,
  MODULE_ID_OPTIONS,
  TCP_DF_LINE_DISTANCE_METERS,
  type AssetTypeSettings,
  type BaseMapOption,
  type DrawShapeType,
  type JammerPopupControlState,
  type PersistedDrawShape,
  type SavedMapView,
  JAMMING_CODE_OPTIONS,
  DELHI_CENTER,
  // TRIANGULATION_RAY_COLORS,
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
  toQuadKey,
} from "./mapViewUtils";
import MapOverlaysPanel from "./MapOverlaysPanel";
import {
  Save,
  RotateCcw,
  Crosshair,
  Radio,
  AlertTriangle,
  GitBranch,
  Eye,
  EyeOff,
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
  Maximize,
  X,
  Clock,
  Check,
  ChevronDown,
} from "lucide-react";

import "leaflet-ellipse";
import { resolveAlertRecordTitle } from "../utils/alertTitle";

// import { triangulate,
//   getBearingLine,
//   systemColor,type Station } from "../features/df-intelligence/utils/triangulation";

import { useDFContextSafe as useDFContext } from "../features/df-intelligence/context/DFContext";

import {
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

import AssetMapFilterSidebar from "./AssetMapFilterSidebar";



const ASSET_ICON_COLOR_OVERRIDES_KEY =
  "ui.operator.map.assetIconColorOverrides";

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
  isDfIntelligence?: boolean;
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
    power: number;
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
  hideToolbar?: boolean;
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
    console.log("focusLocation =", focusLocation);

    if (!focusLocation) return;

    map.flyTo(
      [focusLocation.lat, focusLocation.lng],
      focusLocation.zoom ?? 18,
      {
        animate: true,
        duration: 1.5,
      }
    );
  }, [focusLocation, map]);


  useEffect(() => {
    const focusKey = focusLocation
      ? `${focusLocation.lat},${focusLocation.lng},${focusLocation.zoom ?? ""}`
      : null;
    if (focusKey && focusKey !== prevFocusRef.current) {
      userInteractedRef.current = false;
      lastTargetKeyRef.current = null;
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
}: {
  setLatitude: React.Dispatch<
    React.SetStateAction<string>
  >;

  setLongitude: React.Dispatch<
    React.SetStateAction<string>
  >;

  setRadius: React.Dispatch<
    React.SetStateAction<string>
  >;
}) {
  useMapEvents({
    click(event) {
      const lat = event.latlng.lat;
      const lng = event.latlng.lng;

      // Automatically fill coordinates
      setLatitude(lat.toFixed(6));
      setLongitude(lng.toFixed(6));

      // Default radius = 5 KM only when empty
      setRadius((currentRadius) =>
        currentRadius.trim() === ""
          ? "5"
          : currentRadius
      );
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

function BingTileLayer({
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


      const [mapFlyTo, setMapFlyTo] =
  useState<{
    lat: number;
    lng: number;
    zoom?: number;
  } | null>(null);
  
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

  const stationLayersRef = useRef<Record<string, {
    solidLine: L.Polyline;
    mainDashed: L.Polyline | null;
    fadeSegs: L.Polyline[];
  }>>({});

  const triangulationLayersRef = useRef<{
    markers: L.CircleMarker[];
    ellipse: any | null;
    polygon: L.Polygon | null;
  }>({ markers: [], ellipse: null, polygon: null });

  // 1. Initialize layerGroup once
  useEffect(() => {
    const group = L.layerGroup().addTo(map);
    groupRef.current = group;
    return () => {
      map.removeLayer(group);
      groupRef.current = null;
    };
  }, [map]);

  // 2. Sync Station Bearing Lines
  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;

    if (!showOverlay) {
      Object.values(stationLayersRef.current).forEach(layers => {
        group.removeLayer(layers.solidLine);
        if (layers.mainDashed) group.removeLayer(layers.mainDashed);
        layers.fadeSegs.forEach(seg => group.removeLayer(seg));
      });
      stationLayersRef.current = {};
      return;
    }

    const currentIds = new Set(stations.map((st) => st.system_id));

    // Remove stale layers
    Object.keys(stationLayersRef.current).forEach((sid) => {
      if (!currentIds.has(sid)) {
        const layers = stationLayersRef.current[sid];
        group.removeLayer(layers.solidLine);
        if (layers.mainDashed) group.removeLayer(layers.mainDashed);
        layers.fadeSegs.forEach(seg => group.removeLayer(seg));
        delete stationLayersRef.current[sid];
      }
    });

    // Add or update active layers
    stations.forEach((st) => {
      if (isNaN(st.bearing)) return;
      const color = systemColor(st.system_id, systemIds);

      const pwr = Number.isFinite(st.power) ? Math.max(-120, Math.min(0, st.power)) : -60;
      const pwrFraction = (pwr + 120) / 120; // 0 at -120 dBm, 1 at 0 dBm

      const latRad = (st.lat * Math.PI) / 180;
      const metersPerPixel = (156543.033928 * Math.cos(latRad)) / Math.pow(2, map.getZoom() || 13);
      const solidDistanceM = 180 * metersPerPixel;

      const minLengthKm = Math.max(30, (solidDistanceM / 1000) + 15);
      const totalLengthKm = minLengthKm + pwrFraction * (150 - minLengthKm);
      const totalLengthM = totalLengthKm * 1000;

      const baselineCoords = getBearingLine(st.lat, st.lon, st.bearing, 150);
      const style = getBearingStyleFromPower(st.power, 2.5, 0.9);

      if (!baselineCoords || baselineCoords.length < 2) return;
      const startPos = baselineCoords[0];
      const baselineEnd = baselineCoords[1];

      const splitPoint = destinationPointFromBearing(startPos, st.bearing, solidDistanceM);

      let layers = stationLayersRef.current[st.system_id];

      if (!layers) {
        const solidLine = L.polyline([startPos, splitPoint], {
          color, weight: style.weight, opacity: style.opacity, interactive: false
        });
        solidLine.on("add", () => {
          const el = (solidLine as any)._path as SVGPathElement;
          if (el) el.classList.add("df-line");
        });
        solidLine.addTo(group);

        layers = { solidLine, mainDashed: null, fadeSegs: [] };
        stationLayersRef.current[st.system_id] = layers;
      } else {
        layers.solidLine.setLatLngs([startPos, splitPoint]);
        layers.solidLine.setStyle({ color, weight: style.weight, opacity: style.opacity });
      }

      const interpolateAlongBaseline = (distanceM: number): [number, number] => {
        if (distanceM <= solidDistanceM) return splitPoint;
        const fraction = Math.min(1, Math.max(0, (distanceM - solidDistanceM) / (150000 - solidDistanceM)));
        return [
          splitPoint[0] + fraction * (baselineEnd[0] - splitPoint[0]),
          splitPoint[1] + fraction * (baselineEnd[1] - splitPoint[1]),
        ];
      };

      if (totalLengthM > solidDistanceM) {
        const fadeFraction = 0.35;
        const fadeStartM = Math.max(solidDistanceM, totalLengthM * (1 - fadeFraction));

        if (fadeStartM > solidDistanceM) {
          const fadeStartPoint = interpolateAlongBaseline(fadeStartM);
          if (!layers.mainDashed) {
            layers.mainDashed = L.polyline([splitPoint, fadeStartPoint], {
              color, weight: style.weight, opacity: style.opacity, dashArray: "8 5", interactive: false
            });
            layers.mainDashed.on("add", () => {
              const el = (layers.mainDashed as any)._path as SVGPathElement;
              if (el) el.classList.add("df-line");
            });
            layers.mainDashed.addTo(group);
          } else {
            layers.mainDashed.setLatLngs([splitPoint, fadeStartPoint]);
            layers.mainDashed.setStyle({ color, weight: style.weight, opacity: style.opacity });
          }
        } else if (layers.mainDashed) {
          group.removeLayer(layers.mainDashed);
          layers.mainDashed = null;
        }

        const numFadeSegments = 8;
        while (layers.fadeSegs.length < numFadeSegments) {
          const fadeSeg = L.polyline([], { dashArray: "8 5", interactive: false });
          fadeSeg.on("add", () => {
            const el = (fadeSeg as any)._path as SVGPathElement;
            if (el) el.classList.add("df-line");
          });
          fadeSeg.addTo(group);
          layers.fadeSegs.push(fadeSeg);
        }

        for (let i = 0; i < numFadeSegments; i++) {
          const d1 = fadeStartM + (totalLengthM - fadeStartM) * (i / numFadeSegments);
          const d2 = fadeStartM + (totalLengthM - fadeStartM) * ((i + 1) / numFadeSegments);
          const midFraction = (i + 0.5) / numFadeSegments;
          const segOpacity = style.opacity * (1 - midFraction);

          const fadeSeg = layers.fadeSegs[i];
          if (segOpacity <= 0.01) {
            fadeSeg.setLatLngs([]);
            continue;
          }

          const p1 = interpolateAlongBaseline(d1);
          const p2 = interpolateAlongBaseline(d2);
          fadeSeg.setLatLngs([p1, p2]);
          fadeSeg.setStyle({ color, weight: style.weight, opacity: segOpacity });
        }
      } else {
        if (layers.mainDashed) {
          group.removeLayer(layers.mainDashed);
          layers.mainDashed = null;
        }
        layers.fadeSegs.forEach(seg => seg.setLatLngs([]));
      }
    });
  }, [stations, systemIds, showOverlay, map]);

  // 3. Sync Triangulation
  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;

    const tLayers = triangulationLayersRef.current;

    if (!showOverlay || !triangulation) {
      tLayers.markers.forEach(m => group.removeLayer(m));
      tLayers.markers = [];
      if (tLayers.ellipse) { group.removeLayer(tLayers.ellipse); tLayers.ellipse = null; }
      if (tLayers.polygon) { group.removeLayer(tLayers.polygon); tLayers.polygon = null; }
      return;
    }

    while (tLayers.markers.length < triangulation.intersections.length) {
      const m = L.circleMarker([0, 0], {
        radius: 6, color: "#facc15", fillColor: "#facc15", fillOpacity: 0.9, weight: 2, interactive: false
      }).bindTooltip("RF Intersection").addTo(group);
      tLayers.markers.push(m);
    }
    while (tLayers.markers.length > triangulation.intersections.length) {
      const m = tLayers.markers.pop()!;
      group.removeLayer(m);
    }
    triangulation.intersections.forEach((pt, i) => {
      tLayers.markers[i].setLatLng([pt.lat, pt.lon]);
    });

    const ellipseParams = triangulation.ellipse;
    if (!tLayers.ellipse) {
      // @ts-ignore
      tLayers.ellipse = L.ellipse(
        [triangulation.centroid.lat, triangulation.centroid.lon],
        [ellipseParams.major_axis_m, ellipseParams.minor_axis_m],
        ellipseParams.angle_deg,
        { color: "#60a5fa", weight: 1, fillColor: "#60a5fa", fillOpacity: 0.15, dashArray: "12 8", interactive: false }
      ).addTo(group);
    } else {
      // Safely update or recreate the ellipse plugin layer
      if (typeof tLayers.ellipse.setRadius === 'function') {
        tLayers.ellipse.setLatLng([triangulation.centroid.lat, triangulation.centroid.lon]);
        tLayers.ellipse.setRadius([ellipseParams.major_axis_m, ellipseParams.minor_axis_m]);
        if (typeof tLayers.ellipse.setTilt === 'function') tLayers.ellipse.setTilt(ellipseParams.angle_deg);
      } else {
        group.removeLayer(tLayers.ellipse);
        // @ts-ignore
        tLayers.ellipse = L.ellipse(
          [triangulation.centroid.lat, triangulation.centroid.lon],
          [ellipseParams.major_axis_m, ellipseParams.minor_axis_m],
          ellipseParams.angle_deg,
          { color: "#60a5fa", weight: 1, fillColor: "#60a5fa", fillOpacity: 0.15, dashArray: "12 8", interactive: false }
        ).addTo(group);
      }
    }

    if (triangulation.intersections.length >= 3) {
      const latlngs = triangulation.intersections.map(p => [p.lat, p.lon] as [number, number]);
      if (!tLayers.polygon) {
        tLayers.polygon = L.polygon(latlngs, {
          color: "#ef4444", weight: 1.5, fillColor: "#ef4444", fillOpacity: 0.07
        }).addTo(group);
      } else {
        tLayers.polygon.setLatLngs(latlngs);
      }
    } else if (tLayers.polygon) {
      group.removeLayer(tLayers.polygon);
      tLayers.polygon = null;
    }
  }, [triangulation, showOverlay, map]);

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

function getBearingStyleFromPower(
  power: number | undefined | null,
  defaultWeight: number = 2.5,
  defaultOpacity: number = 0.9,
): { opacity: number; weight: number } {
  if (power === undefined || power === null || isNaN(power)) {
    return { opacity: defaultOpacity, weight: defaultWeight };
  }
  const clampedPower = Math.max(-120, Math.min(0, power));
  const t = (clampedPower + 120) / 120; // 0.0 at -120 dBm, 1.0 at 0 dBm
  const opacity = Number((0.20 + t * 0.80).toFixed(2));

  let weightMult = 1.0;
  if (clampedPower > -60) {
    const s = (clampedPower + 60) / 60; // 0.0 at -60 dBm, 1.0 at 0 dBm
    weightMult = 1.0 + s * 0.5;
  }
  const weight = Number((defaultWeight * weightMult).toFixed(2));

  return { opacity, weight };
}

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
  fencePaths = [],
  selectedAssetId,
  blinkingAssetId = null,
  radarTracks = [],
  assetConnectionMode = "none",
  mapHeight = "500px",
  isDfIntelligence = false,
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
}: Props) {

const [selectedAsset, setSelectedAsset] = useState<any | null>(null);
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radius, setRadius] = useState("");

  const { latestBySystem: globalLatestBySystem, filteredLatestBySystem, systemIds, selectedSystems } = useDFContext();
  const latestBySystem = isDfIntelligence ? filteredLatestBySystem : globalLatestBySystem;
  const [isDark, setIsDark] = useState(false);
  const { mode } = useTheme();
  const defaultCenter = DELHI_CENTER;
  const [blinkOn, setBlinkOn] = useState(true);
  const [highlightedAssetId, setHighlightedAssetId] = useState<string | null>(null);

  const [openPopupAlertIds, setOpenPopupAlertIds] = useState<Set<string>>(new Set());

  const [alertPopupScreenPos, setAlertPopupScreenPos] = useState<{ x: number, y: number } | null>(null);

  const [topAlertId, setTopAlertId] = useState<string | null>(null);

  const [activeLocationKey, setActiveLocationKey] = useState<string | null>(null);

  const popupRefs = useRef<Map<string, L.Popup>>(new Map());

  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      window.dispatchEvent(new Event("resize"));
    }, 50);
    return () => clearTimeout(timer);
  }, [isFullscreen]);


  const [mapZoom, setMapZoom] = useState(13);
  const [mousePosition, setMousePosition] = useState<[number, number] | null>(
    null,
  );
  const [hiddenIntersectionCardIds, setHiddenIntersectionCardIds] = useState<Set<string>>(new Set());
  const [showDfInfoPanel, setShowDfInfoPanel] = useState(false);

  const activeDirectionFinderAssetsRef = useRef<AssetRecord[] | null>(null);

  const doaIconCacheRef = useRef<Map<string, {
    doa: number | null;
    doaColor: string;
    doaLabelText: string;
    labelIcon?: L.DivIcon;
    arrowIcon?: L.DivIcon;
  }>>(new Map());


  // const [searchText, setSearchText] = useState("");

  const [onlyLocatedAssets, setOnlyLocatedAssets] = useState(false);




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

  const stations: Station[] = useMemo(() => {
    return activeIds
      .map((sid) => {
        const r = latestBySystem[sid];
        if (!r) return null;

        const lat = Number(r.lat);
        const lon = Number(r.lon);

        if (isNaN(lat) || isNaN(lon)) return null;

        return {
          system_id: sid,
          lat,
          lon,
          bearing: r.doa,
          power: r.power,
        };
      })
      .filter(Boolean) as Station[];
  }, [activeIds, latestBySystem]);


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
  const [showAssets, setShowAssets] = useState(true);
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
  const [showRangeOverlays, setShowRangeOverlays] = useState(true);

  const [radarTrailDurationMs, setRadarTrailDurationMs] = useState<number>(() => {
    const raw = localStorage.getItem("ui.operator.map.radarTrailDuration");
    const parsed = raw ? Number(raw) : 30000;
    return Number.isFinite(parsed) ? parsed : 30000;
  });

  useEffect(() => {
    localStorage.setItem("ui.operator.map.radarTrailDuration", String(radarTrailDurationMs));
  }, [radarTrailDurationMs]);

  const [showHeatOverlay, setShowHeatOverlay] = useState(true);
  const [showTriangulationOverlay, setShowTriangulationOverlay] =
    useState(false);
  const [showNodeLabels, setShowNodeLabels] = useState<boolean>(() => {
    const raw = localStorage.getItem(MAP_NODE_LABELS_VISIBLE_KEY);
    if (raw === "true") return true;
    if (raw === "false") return false;
    return true;
  });
  const [polygonColor, setPolygonColor] = useState("#0ea5e9");
  const [polylineColor, setPolylineColor] = useState("#16a34a");

  const [fenceBlinkTick, setFenceBlinkTick] = useState(true);
  useEffect(() => {
    const id = setInterval(() => setFenceBlinkTick((v) => !v), 500);
    return () => clearInterval(id);
  }, []);

  const [circleColor, setCircleColor] = useState("#f59e0b");
  const [activeDrawShape, setActiveDrawShape] = useState<DrawShapeType | null>(
    null,
  );
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [toolbarVisible, setToolbarVisible] = useState(true);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [toolbarHeight, setToolbarHeight] = useState(0);





  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) {
      setToolbarHeight(0);
      return;
    }
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height ?? el.clientHeight;
      setToolbarHeight(h);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [toolbarVisible]);

  const TOOLBAR_DIRECTION: "row" | "column" = "row";

  const TOGGLE_SYMBOL_STYLE: "arrow" | "plusminus" = "arrow";
  const mapRef = useRef<L.Map | null>(null);
  const drawControlRef = useRef<any>(null);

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

  const [baseMapId, setBaseMapId] = useState<string>("osm");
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


    const ws = new WebSocket(
      "ws://localhost:8000/ws/rf"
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
        };
      }

      return null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (savedView) {
      localStorage.setItem(MAP_SAVED_VIEW_KEY, JSON.stringify(savedView));
      return;
    }
    localStorage.removeItem(MAP_SAVED_VIEW_KEY);
  }, [savedView]);

  useEffect(() => {
    localStorage.setItem(MAP_NODE_LABELS_VISIBLE_KEY, String(showNodeLabels));
  }, [showNodeLabels]);

  useEffect(() => {
    localStorage.setItem(JAMMER_POPUP_ALPHA_KEY, jammerPopupAlpha.toString());
  }, [jammerPopupAlpha]);

  useEffect(() => {
    localStorage.setItem(JAMMER_RANGE_COLOR_KEY, jammerRangeColor);
  }, [jammerRangeColor]);

  useEffect(() => {
    localStorage.setItem(DF_RANGE_COLOR_KEY, dfRangeColor);
  }, [dfRangeColor]);

  useEffect(() => {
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


  const [searchText, setSearchText] = useState("");

  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [filtersInitialized, setFiltersInitialized] = useState(false);

  const assetTypes = useMemo(() => {
    return [
      ...new Set(
        (assets ?? [])
          .map((a) => (a.type ?? "").trim().toUpperCase())
          .filter(Boolean)
      ),
    ].sort();
  }, [assets]);

  const assetStatuses = useMemo(() => {
    return [
      ...new Set(
        (assets ?? [])
          .map((a) => (a.status ?? "").trim().toUpperCase())
          .filter(Boolean)
      ),
    ].sort();
  }, [assets]);


  useEffect(() => {
    if (
      !filtersInitialized &&
      assetTypes.length > 0 &&
      assetStatuses.length > 0
    ) {
      setSelectedTypes(assetTypes);
      setSelectedStatuses(assetStatuses);
      setFiltersInitialized(true);
    }
  }, [
    filtersInitialized,
    assetTypes,
    assetStatuses,
  ]);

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


  const filteredAssets = useMemo(() => {
    const keyword = searchText.trim().toLowerCase();

    const lat = Number(latitude);
    const lng = Number(longitude);
    const searchRadius = Number(radius);

    return (assets ?? [])
      .filter((asset) => {
        const assetType = (asset.type ?? "").trim().toUpperCase();
        const assetStatus = (asset.status ?? "").trim().toUpperCase();

        if (
          showOnlyDirectionFinders &&
          assetType !== "DIRECTION_FINDER"
        ) {
          return false;
        }

        if (
          keyword &&
          !(
            (asset.name ?? "").toLowerCase().includes(keyword) ||
            assetType.toLowerCase().includes(keyword) ||
            assetStatus.toLowerCase().includes(keyword)
          )
        ) {
          return false;
        }

        if (selectedTypes.length === 0) {
          return false;
        }

        if (!selectedTypes.includes(assetType)) {
          return false;
        }

        if (selectedStatuses.length === 0) {
          return false;
        }

        if (!selectedStatuses.includes(assetStatus)) {
          return false;
        }

        const hasLocation =
          asset.latitude != null &&
          asset.longitude != null;

        if (onlyLocatedAssets && !hasLocation) {
          return false;
        }

        if (
          latitude &&
          longitude &&
          radius &&
          hasLocation
        ) {
          const distance = getDistanceKm(
            lat,
            lng,
            Number(asset.latitude),
            Number(asset.longitude)
          );

          if (distance > searchRadius) {
            return false;
          }

          return true;
        }

        return true;
      })
      .map((asset) => ({
        ...asset,
        distance:
          latitude &&
            longitude &&
            asset.latitude != null &&
            asset.longitude != null
            ? getDistanceKm(
              lat,
              lng,
              Number(asset.latitude),
              Number(asset.longitude)
            )
            : Number.MAX_VALUE,
      }))
      .sort((a, b) => a.distance - b.distance);
  }, [
    assets,
    showOnlyDirectionFinders,
    searchText,
    selectedTypes,
    selectedStatuses,
    onlyLocatedAssets,
    latitude,
    longitude,
    radius,
  ]);

  const visibleAssets = useMemo(() => {
    const keyword = searchText.trim().toLowerCase();

    return (assets ?? []).filter((asset) => {
      const assetType = (asset.type ?? "").trim().toUpperCase();
      const assetStatus = (asset.status ?? "").trim().toUpperCase();

      // ==========================
      // Direction Finder Filter
      // ==========================
      if (
        showOnlyDirectionFinders &&
        assetType !== "DIRECTION_FINDER"
      ) {
        return false;
      }

      // ==========================
      // Search Filter
      // ==========================
      if (keyword) {
        const matchesSearch =
          (asset.name ?? "").toLowerCase().includes(keyword) ||
          assetType.toLowerCase().includes(keyword) ||
          assetStatus.toLowerCase().includes(keyword);

        if (!matchesSearch) {
          return false;
        }
      }

      // ==========================
      // Asset Type Filter
      // ==========================
      if (selectedTypes.length === 0) {
        // None selected → show nothing
        return false;
      }

      if (!selectedTypes.includes(assetType)) {
        return false;
      }

      // ==========================
      // Asset Status Filter
      // ==========================
      if (selectedStatuses.length === 0) {
        // None selected → show nothing
        return false;
      }

      if (!selectedStatuses.includes(assetStatus)) {
        return false;
      }

      // ==========================
      // Only Located Assets
      // ==========================
      const hasLocation =
        asset.latitude != null &&
        asset.longitude != null;

      if (onlyLocatedAssets && !hasLocation) {
        return false;
      }

      return true;
    });
  }, [
    assets,
    searchText,
    selectedTypes,
    selectedStatuses,
    onlyLocatedAssets,
    showOnlyDirectionFinders,
  ]);


  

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

  const directionFinderAssets = useMemo(
    () =>
      visibleAssets.filter(
        (asset) =>
          (asset.type ?? "").trim().toUpperCase() === "DIRECTION_FINDER",
      ),
    [visibleAssets],
  );
  const pointerAnchorAsset =
    directionFinderAssets.find((asset) =>
      asset.name?.toLowerCase().includes("bravo east"),
    ) ??
    directionFinderAssets[0] ??
    null;

  const activeDirectionFinderAssets = useMemo(() => {
    if (!directionFinderAssets || directionFinderAssets.length === 0) return [];
    return directionFinderAssets.filter((asset) => {
      const rawDoa =
        dfBearingLines?.find(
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
        (asset.signal_source ? latestBySystem[asset.signal_source]?.doa : undefined) ??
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

      return typeof rawDoa === "number" && !isNaN(rawDoa);
    });
  }, [directionFinderAssets, dfBearingLines, stations, latestBySystem]);

  activeDirectionFinderAssetsRef.current = activeDirectionFinderAssets;

  const visibleStations = useMemo(() => {
    if (!activeDirectionFinderAssets || activeDirectionFinderAssets.length === 0) return [];
    return stations.filter((st) =>
      activeDirectionFinderAssets.some(
        (asset) =>
          st.system_id === asset.id ||
          st.system_id === asset.name ||
          (asset.signal_source && st.system_id === asset.signal_source) ||
          (Math.abs(st.lat - asset.latitude) < 0.0001 &&
            Math.abs(st.lon - asset.longitude) < 0.0001),
      ),
    );
  }, [stations, activeDirectionFinderAssets]);

  const visibleDfBearingLines = useMemo(() => {
    if (!activeDirectionFinderAssets || activeDirectionFinderAssets.length === 0) return [];
    if (!dfBearingLines) return [];
    return dfBearingLines.filter((line) =>
      activeDirectionFinderAssets.some(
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
  }, [dfBearingLines, activeDirectionFinderAssets]);

  const visibleTriangulation = useMemo(() => {
    if (!activeDirectionFinderAssets || activeDirectionFinderAssets.length === 0) return null;
    if (!triangulation) return null;
    const filteredRays = (triangulation.rays ?? []).filter((ray) =>
      activeDirectionFinderAssets.some(
        (asset) =>
          ray.source_id.includes(asset.id) ||
          ray.source_id.includes(asset.name) ||
          (asset.signal_source && ray.source_id.includes(asset.signal_source)) ||
          (Math.abs(ray.source_latitude - asset.latitude) < 0.0001 &&
            Math.abs(ray.source_longitude - asset.longitude) < 0.0001),
      ),
    );
    return { ...triangulation, rays: filteredRays };
  }, [triangulation, activeDirectionFinderAssets]);

  const visibleTriangulationData = useMemo(() => {
    if (!activeDirectionFinderAssets || activeDirectionFinderAssets.length === 0) return null;
    if (!triangulationData) return null;
    const filteredRays = (triangulationData.rays ?? []).filter((ray) =>
      activeDirectionFinderAssets.some(
        (asset) =>
          ray.source_id.includes(asset.id) ||
          ray.source_id.includes(asset.name) ||
          (asset.signal_source && ray.source_id.includes(asset.signal_source)) ||
          (Math.abs(ray.source_latitude - asset.latitude) < 0.0001 &&
            Math.abs(ray.source_longitude - asset.longitude) < 0.0001),
      ),
    );
    return { ...triangulationData, rays: filteredRays };
  }, [triangulationData, activeDirectionFinderAssets]);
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
    // If parent requested a focus location, prefer that
    (focusLocation ? [focusLocation.lat, focusLocation.lng] as [number, number] :
      (triangulationCentroid
        ? triangulationCentroid
        : hasAlertMarkers
          ? [
            alertMarkers[0].latitude as number,
            alertMarkers[0].longitude as number,
          ]
          : hasAssets
            ? [visibleAssets[0].latitude, visibleAssets[0].longitude]
            : hasSignals
              ? [signals[0].latitude, signals[0].longitude]
              : hasHeatCells
                ? [heatCells[0].latitude_bucket, heatCells[0].longitude_bucket]
                : hasCoverage
                  ? [coveragePoints[0].latitude, coveragePoints[0].longitude]
                  : defaultCenter)),
    [
      focusLocation,
      triangulationCentroid,
      hasAlertMarkers,
      hasAssets,
      hasSignals,
      hasHeatCells,
      hasCoverage,
      alertMarkers,
      visibleAssets,
      signals,
      heatCells,
      coveragePoints,
      defaultCenter,
    ],
  );
  const hasSavedView = savedView !== null;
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
    BASE_MAP_OPTIONS.find((option) => option.id === baseMapId) ??
    BASE_MAP_OPTIONS[0];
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
    if (isOfflineBaseMap || baseMapTileLoads > 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      setBaseMapId((current) => {
        if (current === "offline-local" || current === "offline-blank") {
          return current;
        }
        setAutoOfflineFallbackActive(true);
        return "offline-local";
      });
    }, 12000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isOfflineBaseMap, baseMapTileLoads]);

  useEffect(() => {
    if (!autoOfflineFallbackActive || !isOfflineBaseMap || !navigator.onLine) {
      return;
    }

    const timer = window.setTimeout(() => {
      setBaseMapId("osm");
    }, 15000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [autoOfflineFallbackActive, isOfflineBaseMap]);

  useEffect(() => {
    if (baseMapTileErrors < 2 || baseMapId === "offline-blank") {
      return;
    }

    if (baseMapId !== "offline-local") {
      setAutoOfflineFallbackActive(true);
      setBaseMapId("offline-local");
      return;
    }

    setAutoOfflineFallbackActive(true);
    setBaseMapId("offline-blank");
  }, [baseMapId, baseMapTileErrors]);
  const resetFitPoints: Array<[number, number]> = useMemo(() => {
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

    const clean = rawId.replace(/^(station-|dfline-|ray-|lob-overlay-int-|dfnode-|df-)/i, "").trim();
    if (!clean) return directionFinderAssets[defaultIdx]?.name || `DF ${defaultIdx + 1}`;

    // 1. Direct string match against human-readable assets (directionFinderAssets & assets)
    const assetCandidates = [...directionFinderAssets, ...(assets ?? [])];
    const stringMatched = assetCandidates.find((a) => {
      const id = a.id || a.system_id || "";
      const name = a.name || "";
      const sig = a.signal_source || "";
      if (!id && !name && !sig) return false;
      if (rawId === id || rawId === name || rawId === sig) return true;
      if (clean === id || clean === name || clean === sig) return true;
      if (id && (rawId.includes(id) || id.includes(rawId) || clean.includes(id) || id.includes(clean))) return true;
      if (name && (rawId.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(rawId.toLowerCase()) || clean.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(clean.toLowerCase()))) return true;
      if (sig && (rawId.includes(sig) || sig.includes(rawId) || clean.includes(sig) || sig.includes(clean))) return true;
      return false;
    });

    if (stringMatched && stringMatched.name && stringMatched.name.trim().length > 0) {
      return stringMatched.name;
    }

    // 2. Coordinate & registry cross-reference: check if rawId / clean corresponds to a station, bearing line, or detection with coordinates
    let targetLat: number | undefined;
    let targetLon: number | undefined;

    const matchedStation = stations?.find((s) => s.system_id === rawId || s.system_id === clean || s.system_id.includes(clean) || clean.includes(s.system_id));
    if (matchedStation && typeof matchedStation.lat === "number" && typeof matchedStation.lon === "number") {
      targetLat = matchedStation.lat;
      targetLon = matchedStation.lon;
    } else {
      const matchedLine = dfBearingLines?.find((l) => l.key === rawId || l.key === clean || l.key.includes(clean) || clean.includes(l.key));
      if (matchedLine && matchedLine.positions && matchedLine.positions[0]) {
        targetLat = matchedLine.positions[0][0];
        targetLon = matchedLine.positions[0][1];
      } else if (latestBySystem) {
        const matchedDet = latestBySystem[rawId] || latestBySystem[clean] || Object.values(latestBySystem).find((d) => d.source_node === rawId || d.source_node === clean || (d.source_node && (d.source_node.includes(clean) || clean.includes(d.source_node))));
        if (matchedDet && typeof matchedDet.lat === "number" && typeof matchedDet.lon === "number") {
          targetLat = matchedDet.lat;
          targetLon = matchedDet.lon;
        }
      }
    }

    if (typeof targetLat === "number" && typeof targetLon === "number" && !isNaN(targetLat) && !isNaN(targetLon)) {
      const coordMatched = assetCandidates.find((a) => {
        if (typeof a.latitude === "number" && typeof a.longitude === "number" && !isNaN(a.latitude) && !isNaN(a.longitude)) {
          return Math.abs(a.latitude - targetLat) < 0.0001 && Math.abs(a.longitude - targetLon) < 0.0001;
        }
        return false;
      });
      if (coordMatched && coordMatched.name && coordMatched.name.trim().length > 0) {
        return coordMatched.name;
      }
    }

    // 3. Fallback check on all candidates (including dfSensorMarkers or stations if they have names)
    const allCandidates = [
      ...assetCandidates,
      ...(stations ?? []),
      ...(dfSensorMarkers ?? []),
    ];

    const fallbackMatched = allCandidates.find((a) => {
      const id = a.id || a.system_id || "";
      const name = a.name || "";
      const sig = a.signal_source || "";
      if (rawId === id || rawId === name || rawId === sig || clean === id || clean === name || clean === sig) return true;
      return false;
    });

    if (fallbackMatched && fallbackMatched.name && fallbackMatched.name.trim().length > 0) {
      return fallbackMatched.name;
    }

    if (fallbackMatched && (fallbackMatched.id || fallbackMatched.system_id)) {
      return fallbackMatched.id || fallbackMatched.system_id;
    }

    if (clean && !clean.match(/^\d+$/)) return clean;
    return directionFinderAssets[defaultIdx]?.name || `DF ${defaultIdx + 1}`;
  }, [directionFinderAssets, assets, stations, dfSensorMarkers, dfBearingLines, latestBySystem]);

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

    if (showSignals && triangulationIntersections && triangulationIntersections.length > 0) {
      // Backend already provided intersection coordinates; do not re-intersect rays on frontend.
    } else if (showSignals && visibleTriangulation?.rays && visibleTriangulation.rays.length > 0) {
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

    const results: { id: string; lat: number; lon: number; df1?: string; df2?: string; distanceKm?: number; dfDistances?: { name: string; distanceKm: number }[] }[] = [];

    if (showSignals && triangulationIntersections && triangulationIntersections.length > 0) {
      triangulationIntersections.forEach((pt: any, idx: number) => {
        const lat = typeof pt.latitude === "number" ? pt.latitude : pt.lat;
        const lon = typeof pt.longitude === "number" ? pt.longitude : pt.lon;
        if (typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon)) {
          const sources = pt.sourceSystemIds || pt.sourceSensorIds || [];
          const dfDistances: { name: string; distanceKm: number }[] = [];
          let df1 = sources[0] ? getCleanDfName(sources[0], 0) : (directionFinderAssets[0]?.name || "DF 1");
          let df2 = sources[1] ? getCleanDfName(sources[1], 1) : (directionFinderAssets[1]?.name || "DF 2");

          if (Array.isArray(sources) && sources.length > 0) {
            sources.forEach((src: string, srcIdx: number) => {
              const cleanName = getCleanDfName(src, srcIdx);
              let srcLat: number | undefined;
              let srcLon: number | undefined;
              const matchedAsset = directionFinderAssets.find((a) => a.id === src || a.name === src || a.signal_source === src || a.system_id === src);
              if (matchedAsset && typeof matchedAsset.latitude === "number" && typeof matchedAsset.longitude === "number") {
                srcLat = matchedAsset.latitude;
                srcLon = matchedAsset.longitude;
              } else {
                const matchedStation = visibleStations?.find((s) => s.system_id === src || s.name === src || s.id === src);
                if (matchedStation && typeof matchedStation.lat === "number" && typeof matchedStation.lon === "number") {
                  srcLat = matchedStation.lat;
                  srcLon = matchedStation.lon;
                } else if (directionFinderAssets[srcIdx] && typeof directionFinderAssets[srcIdx].latitude === "number" && typeof directionFinderAssets[srcIdx].longitude === "number") {
                  srcLat = directionFinderAssets[srcIdx].latitude;
                  srcLon = directionFinderAssets[srcIdx].longitude;
                }
              }
              if (typeof srcLat === "number" && typeof srcLon === "number" && Number.isFinite(srcLat) && Number.isFinite(srcLon)) {
                const dKm = L.latLng(srcLat, srcLon).distanceTo(L.latLng(lat, lon)) / 1000;
                dfDistances.push({ name: cleanName, distanceKm: dKm });
              }
            });
            if (dfDistances[0]) df1 = dfDistances[0].name;
            if (dfDistances[1]) df2 = dfDistances[1].name;
          } else if (directionFinderAssets.length >= 2) {
            directionFinderAssets.slice(0, Math.max(2, directionFinderAssets.length)).forEach((asset, aIdx) => {
              const cleanName = asset.name || asset.id || `DF ${aIdx + 1}`;
              if (typeof asset.latitude === "number" && typeof asset.longitude === "number" && Number.isFinite(asset.latitude) && Number.isFinite(asset.longitude)) {
                const dKm = L.latLng(asset.latitude, asset.longitude).distanceTo(L.latLng(lat, lon)) / 1000;
                dfDistances.push({ name: cleanName, distanceKm: dKm });
              }
            });
            if (dfDistances[0]) df1 = dfDistances[0].name;
            if (dfDistances[1]) df2 = dfDistances[1].name;
          }

          const distanceKm = dfDistances[0]?.distanceKm;
          results.push({
            id: pt.id || `backend-int-${lat.toFixed(5)}-${lon.toFixed(5)}`,
            lat,
            lon,
            df1,
            df2,
            distanceKm,
            dfDistances,
          });
        }
      });
    }

    if (segments.length >= 2) {
      for (let i = 0; i < segments.length; i++) {
        for (let j = i + 1; j < segments.length; j++) {
          const s1 = segments[i];
          const s2 = segments[j];

          const P1 = L.CRS.EPSG3857.project(L.latLng(s1.p1[0], s1.p1[1]));
          const P2 = L.CRS.EPSG3857.project(L.latLng(s1.p2[0], s1.p2[1]));
          const P3 = L.CRS.EPSG3857.project(L.latLng(s2.p1[0], s2.p1[1]));
          const P4 = L.CRS.EPSG3857.project(L.latLng(s2.p2[0], s2.p2[1]));

          const x1 = P1.x, y1 = P1.y;
          const x2 = P2.x, y2 = P2.y;
          const x3 = P3.x, y3 = P3.y;
          const x4 = P4.x, y4 = P4.y;

          const dx1 = x2 - x1, dy1 = y2 - y1;
          const dx2 = x4 - x3, dy2 = y4 - y3;

          const det = dx1 * dy2 - dy1 * dx2;
          if (Math.abs(det) < 1e-10) continue;

          const t = ((x3 - x1) * dy2 - (y3 - y1) * dx2) / det;
          const u = ((x3 - x1) * dy1 - (y3 - y1) * dx1) / det;

          if (t < 0 || t > 1 || u < 0 || u > 1) continue;

          const X_int = x1 + t * dx1;
          const Y_int = y1 + t * dy1;

          const unproj = L.CRS.EPSG3857.unproject(L.point(X_int, Y_int));
          const lat_int = unproj.lat;
          const lon_int = unproj.lng;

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

          const isDuplicate = results.some(
            (ex) =>
              Math.abs(ex.lat - lat_int) < 1e-6 &&
              Math.abs(ex.lon - lon_int) < 1e-6
          );
          if (!isDuplicate) {
            let df1Label = getCleanDfName(s1.id, 0);
            let df2Label = getCleanDfName(s2.id, 1);
            let df1Lat = s1.p1[0];
            let df1Lon = s1.p1[1];
            let df2Lat = s2.p1[0];
            let df2Lon = s2.p1[1];
            if (df1Label === df2Label && directionFinderAssets.length >= 2) {
              df1Label = directionFinderAssets[0].name || directionFinderAssets[0].id || "DF 1";
              df2Label = directionFinderAssets[1].name || directionFinderAssets[1].id || "DF 2";
              if (typeof directionFinderAssets[0].latitude === "number" && typeof directionFinderAssets[0].longitude === "number") {
                df1Lat = directionFinderAssets[0].latitude;
                df1Lon = directionFinderAssets[0].longitude;
              }
              if (typeof directionFinderAssets[1].latitude === "number" && typeof directionFinderAssets[1].longitude === "number") {
                df2Lat = directionFinderAssets[1].latitude;
                df2Lon = directionFinderAssets[1].longitude;
              }
            }
            let distanceKm: number | undefined;
            let dist2: number | undefined;
            if (Number.isFinite(df1Lat) && Number.isFinite(df1Lon) && Number.isFinite(lat_int) && Number.isFinite(lon_int)) {
              distanceKm = L.latLng(df1Lat, df1Lon).distanceTo(L.latLng(lat_int, lon_int)) / 1000;
            }
            if (Number.isFinite(df2Lat) && Number.isFinite(df2Lon) && Number.isFinite(lat_int) && Number.isFinite(lon_int)) {
              dist2 = L.latLng(df2Lat, df2Lon).distanceTo(L.latLng(lat_int, lon_int)) / 1000;
            }
            const dfDistances: { name: string; distanceKm: number }[] = [];
            if (typeof distanceKm === "number" && !isNaN(distanceKm)) {
              dfDistances.push({ name: df1Label, distanceKm });
            }
            if (typeof dist2 === "number" && !isNaN(dist2)) {
              dfDistances.push({ name: df2Label, distanceKm: dist2 });
            }
            results.push({
              id: `lob-overlay-int-${s1.id}-${s2.id}-${lat_int.toFixed(5)}-${lon_int.toFixed(5)}`,
              lat: lat_int,
              lon: lon_int,
              df1: df1Label,
              df2: df2Label,
              distanceKm,
              dfDistances,
            });
          }
        }
      }
    }

    return results;
  }, [showTriangulationOverlay, directionFinderAssets, visibleStations, visibleDfBearingLines, showSignals, visibleTriangulation, triangulationIntersections, getCleanDfName]);

  const panelIntersections = useMemo(() => {
    if (!showTriangulationOverlay) return [];
    const list: { id: string; lat: number; lon: number; df1: string; df2: string; distanceKm?: number; dfDistances?: { name: string; distanceKm: number }[] }[] = [];

    lobIntersections.forEach((pt) => {
      let df1 = pt.df1 ? getCleanDfName(pt.df1, 0) : (directionFinderAssets[0]?.name || "DF 1");
      let df2 = pt.df2 ? getCleanDfName(pt.df2, 1) : (directionFinderAssets[1]?.name || "DF 2");
      let df1Lat: number | undefined;
      let df1Lon: number | undefined;
      let df2Lat: number | undefined;
      let df2Lon: number | undefined;
      if (df1 === df2 && directionFinderAssets.length >= 2) {
        df1 = directionFinderAssets[0].name || directionFinderAssets[0].id || "DF 1";
        df2 = directionFinderAssets[1].name || directionFinderAssets[1].id || "DF 2";
        if (typeof directionFinderAssets[0].latitude === "number" && typeof directionFinderAssets[0].longitude === "number") {
          df1Lat = directionFinderAssets[0].latitude;
          df1Lon = directionFinderAssets[0].longitude;
        }
        if (typeof directionFinderAssets[1].latitude === "number" && typeof directionFinderAssets[1].longitude === "number") {
          df2Lat = directionFinderAssets[1].latitude;
          df2Lon = directionFinderAssets[1].longitude;
        }
      }
      let distanceKm = pt.distanceKm;
      let dfDistances = pt.dfDistances ? [...pt.dfDistances] : undefined;
      if (!dfDistances || dfDistances.length === 0) {
        dfDistances = [];
        if (typeof distanceKm !== "number" && typeof df1Lat === "number" && typeof df1Lon === "number" && Number.isFinite(df1Lat) && Number.isFinite(df1Lon)) {
          distanceKm = L.latLng(df1Lat, df1Lon).distanceTo(L.latLng(pt.lat, pt.lon)) / 1000;
        }
        if (typeof distanceKm === "number" && !isNaN(distanceKm)) {
          dfDistances.push({ name: df1, distanceKm });
        }
        let dist2: number | undefined;
        if (typeof df2Lat === "number" && typeof df2Lon === "number" && Number.isFinite(df2Lat) && Number.isFinite(df2Lon)) {
          dist2 = L.latLng(df2Lat, df2Lon).distanceTo(L.latLng(pt.lat, pt.lon)) / 1000;
        } else if (directionFinderAssets[1] && typeof directionFinderAssets[1].latitude === "number" && typeof directionFinderAssets[1].longitude === "number") {
          dist2 = L.latLng(directionFinderAssets[1].latitude, directionFinderAssets[1].longitude).distanceTo(L.latLng(pt.lat, pt.lon)) / 1000;
        }
        if (typeof dist2 === "number" && !isNaN(dist2)) {
          dfDistances.push({ name: df2, distanceKm: dist2 });
        }
      } else {
        dfDistances = dfDistances.map((d, dIdx) => ({
          name: getCleanDfName(d.name, dIdx),
          distanceKm: d.distanceKm,
        }));
      }
      list.push({
        id: pt.id,
        lat: pt.lat,
        lon: pt.lon,
        df1,
        df2,
        distanceKm,
        dfDistances,
      });
    });

    triangulationIntersections.forEach((pt: any, idx: number) => {
      const lat = typeof pt.latitude === "number" ? pt.latitude : pt.lat;
      const lon = typeof pt.longitude === "number" ? pt.longitude : pt.lon;
      if (typeof lat !== "number" || typeof lon !== "number") return;

      const isDup = list.some(
        (ex) => Math.abs(ex.lat - lat) < 1e-6 && Math.abs(ex.lon - lon) < 1e-6
      );
      if (!isDup) {
        const sources = pt.sourceSystemIds || pt.sourceSensorIds || [];
        const dfDistances: { name: string; distanceKm: number }[] = [];
        let df1 = sources[0] ? getCleanDfName(sources[0], 0) : (directionFinderAssets[0]?.name || "DF 1");
        let df2 = sources[1] ? getCleanDfName(sources[1], 1) : (directionFinderAssets[1]?.name || "DF 2");

        if (Array.isArray(sources) && sources.length > 0) {
          sources.forEach((src: string, srcIdx: number) => {
            const cleanName = getCleanDfName(src, srcIdx);
            let srcLat: number | undefined;
            let srcLon: number | undefined;
            const matchedAsset = directionFinderAssets.find((a) => a.id === src || a.name === src || a.signal_source === src || a.system_id === src);
            if (matchedAsset && typeof matchedAsset.latitude === "number" && typeof matchedAsset.longitude === "number") {
              srcLat = matchedAsset.latitude;
              srcLon = matchedAsset.longitude;
            } else {
              const matchedStation = stations.find((s) => s.system_id === src || s.name === src || s.id === src);
              if (matchedStation && typeof matchedStation.lat === "number" && typeof matchedStation.lon === "number") {
                srcLat = matchedStation.lat;
                srcLon = matchedStation.lon;
              } else if (directionFinderAssets[srcIdx] && typeof directionFinderAssets[srcIdx].latitude === "number" && typeof directionFinderAssets[srcIdx].longitude === "number") {
                srcLat = directionFinderAssets[srcIdx].latitude;
                srcLon = directionFinderAssets[srcIdx].longitude;
              }
            }
            if (typeof srcLat === "number" && typeof srcLon === "number" && Number.isFinite(srcLat) && Number.isFinite(srcLon) && Number.isFinite(lat) && Number.isFinite(lon)) {
              const dKm = L.latLng(srcLat, srcLon).distanceTo(L.latLng(lat, lon)) / 1000;
              dfDistances.push({ name: cleanName, distanceKm: dKm });
            }
          });
          if (dfDistances[0]) df1 = dfDistances[0].name;
          if (dfDistances[1]) df2 = dfDistances[1].name;
        } else if (directionFinderAssets.length >= 2) {
          directionFinderAssets.slice(0, Math.max(2, directionFinderAssets.length)).forEach((asset, aIdx) => {
            const cleanName = asset.name || asset.id || `DF ${aIdx + 1}`;
            if (typeof asset.latitude === "number" && typeof asset.longitude === "number" && Number.isFinite(asset.latitude) && Number.isFinite(asset.longitude) && Number.isFinite(lat) && Number.isFinite(lon)) {
              const dKm = L.latLng(asset.latitude, asset.longitude).distanceTo(L.latLng(lat, lon)) / 1000;
              dfDistances.push({ name: cleanName, distanceKm: dKm });
            }
          });
          if (dfDistances[0]) df1 = dfDistances[0].name;
          if (dfDistances[1]) df2 = dfDistances[1].name;
        }

        let distanceKm = dfDistances[0]?.distanceKm;
        list.push({
          id: `backend-int-${idx}`,
          lat,
          lon,
          df1,
          df2,
          distanceKm,
          dfDistances,
        });
      }
    });

    return list;
  }, [showTriangulationOverlay, lobIntersections, triangulationIntersections, directionFinderAssets, stations, getCleanDfName]);

  useEffect(() => {
    if (!showTriangulationOverlay) return;
    processActiveIntersections(panelIntersections);
  }, [showTriangulationOverlay, panelIntersections]);

  // ── COMPASS OVERLAY ADDED ──
  const COMPASS_DEGREE_HEADINGS = useMemo(() => [45, 90, 135, 180, 225, 270, 315], []);
  const COMPASS_CARDINAL_HEADINGS = useMemo(() => [
    { heading: 0, label: "N" },
    { heading: 90, label: "E" },
    { heading: 180, label: "S" },
    { heading: 270, label: "W" },
  ], []);

  const dfCircleScaleFactors = useMemo(() => {
    const scaleMap = new Map<string, number>();
    if (!showAssets || !showRangeOverlays || !activeDirectionFinderAssets || activeDirectionFinderAssets.length <= 2) {
      return scaleMap;
    }

    activeDirectionFinderAssets.forEach((asset) => {
      const key = asset.id || asset.name || `${asset.latitude}-${asset.longitude}`;
      const nominalRadiusM = getAssetCircleRadiusMeters(asset);
      if (!nominalRadiusM || nominalRadiusM <= 0) {
        scaleMap.set(key, 1);
        return;
      }

      const overlappingNeighbors: { distM: number }[] = [];
      activeDirectionFinderAssets.forEach((other) => {
        if (other === asset) return;
        const otherRadiusM = getAssetCircleRadiusMeters(other);
        if (!otherRadiusM || otherRadiusM <= 0) return;

        const dy = (asset.latitude - other.latitude) * 111320;
        const dx = (asset.longitude - other.longitude) * 111320 * Math.cos((asset.latitude * Math.PI) / 180);
        const distM = Math.sqrt(dx * dx + dy * dy);

        if (distM < (nominalRadiusM + otherRadiusM) * 0.75) {
          overlappingNeighbors.push({ distM });
        }
      });

      // Scenario 1: Only 1 or 2 DFs total (self + <= 1 neighbor)
      if (overlappingNeighbors.length + 1 <= 2) {
        scaleMap.set(key, 1);
        return;
      }

      // Scenario 2: Clustered DFs (> 2 DFs occupying very similar lat/lon positions)
      const minDist = Math.min(...overlappingNeighbors.map((n) => n.distM));
      const targetRadiusM = Math.min(nominalRadiusM * 0.55, Math.max(nominalRadiusM * 0.15, minDist * 0.45));
      scaleMap.set(key, targetRadiusM / nominalRadiusM);
    });

    return scaleMap;
  }, [showAssets, showRangeOverlays, activeDirectionFinderAssets]);

  const dfClusterVisualStyles = useMemo(() => {
    const styleMap = new Map<string, { fillColor: string; fillOpacity: number; isClustered: boolean }>();
    if (!showAssets || !showRangeOverlays || !activeDirectionFinderAssets) {
      return styleMap;
    }

    const isLightMode = mode === "light";
    const defaultFill = isLightMode ? "#1e40af" : "#000000";
    const defaultOpacity = isLightMode ? 0.26 : 0.30;

    // Filter to only clustered DFs (reusing existing detection where scaleFactor < 1)
    const clusteredAssets = activeDirectionFinderAssets.filter((a) => {
      const key = a.id || a.name || `${a.latitude}-${a.longitude}`;
      const scale = dfCircleScaleFactors.get(key) ?? 1;
      return scale < 1;
    });

    // Sort clustered assets deterministically by id/name so DF 1, DF 2, DF 3 get consistent colors
    const sortedClustered = [...clusteredAssets].sort((a, b) =>
      (a.id || a.name || "").localeCompare(b.id || b.name || "")
    );

    // Tactical palette for clustered DFs (Blue, Green, Amber, Purple, Cyan)
    const palette = isLightMode
      ? ["#1e40af", "#16a34a", "#d97706", "#70637dff", "#0891b2"]
      : ["#000000", "#064e3b", "#78350f", "#260a51ff", "#164e63"];

    // Check if any clustered DF is currently selected
    const isAnyClusteredSelected = sortedClustered.some((a) => {
      const sid = a.id || a.name || "";
      if (highlightedAssetId && (highlightedAssetId === sid || highlightedAssetId === a.id)) return true;
      if (highlightedDfSensorId && (highlightedDfSensorId === sid || highlightedDfSensorId === a.id)) return true;
      if (selectedSystems && selectedSystems.length > 0 && (selectedSystems.includes(sid) || selectedSystems.includes(a.id || ""))) return true;
      return false;
    });

    activeDirectionFinderAssets.forEach((asset) => {
      const key = asset.id || asset.name || `${asset.latitude}-${asset.longitude}`;
      const scale = dfCircleScaleFactors.get(key) ?? 1;

      if (scale >= 1) {
        // Non-clustered DF: continue rendering exactly as today with zero visual changes
        styleMap.set(key, { fillColor: defaultFill, fillOpacity: defaultOpacity, isClustered: false });
      } else {
        // Clustered DF: assign unique tactical color
        const idx = sortedClustered.indexOf(asset);
        const fillColor = palette[idx % palette.length];

        // Check if this specific DF is selected
        const sid = asset.id || asset.name || "";
        const isThisSelected =
          (highlightedAssetId && (highlightedAssetId === sid || highlightedAssetId === asset.id)) ||
          (highlightedDfSensorId && (highlightedDfSensorId === sid || highlightedDfSensorId === asset.id)) ||
          (selectedSystems && selectedSystems.length > 0 && (selectedSystems.includes(sid) || selectedSystems.includes(asset.id || "")));

        // If another clustered DF is selected and this one is not, slightly reduce opacity to improve readability
        const fillOpacity = (isAnyClusteredSelected && !isThisSelected) ? defaultOpacity * 0.55 : defaultOpacity;

        styleMap.set(key, { fillColor, fillOpacity, isClustered: true });
      }
    });

    return styleMap;
  }, [showAssets, showRangeOverlays, activeDirectionFinderAssets, dfCircleScaleFactors, mode, highlightedAssetId, highlightedDfSensorId, selectedSystems]);

  const activeDfGeometryFingerprint = useMemo(() => {
    if (!showAssets || !showRangeOverlays || !showTriangulationOverlay || !activeDirectionFinderAssets || activeDirectionFinderAssets.length === 0) {
      return "inactive";
    }
    return activeDirectionFinderAssets
      .map((asset) => {
        const nominalRadiusM = getAssetCircleRadiusMeters(asset) || 0;
        const key = asset.id || asset.name || `${asset.latitude}-${asset.longitude}`;
        const scaleFactor = dfCircleScaleFactors.get(key) ?? 1;
        return `${key}:${asset.latitude.toFixed(6)},${asset.longitude.toFixed(6)}:${nominalRadiusM}:${scaleFactor}`;
      })
      .sort()
      .join("|");
  }, [showAssets, showRangeOverlays, showTriangulationOverlay, activeDirectionFinderAssets, dfCircleScaleFactors]);

  const dfCompassGeometry = useMemo(() => {
    if (!showAssets || !showRangeOverlays || !showTriangulationOverlay || activeDfGeometryFingerprint === "inactive") {
      return new Map();
    }
    const geomMap = new Map<string, {
      visibilityMode: "HIGH" | "MEDIUM" | "LOW";
      degreeLabels: { heading: number; label: string; pos: [number, number]; icon?: L.DivIcon }[];
      cardinalLabels: { heading: number; label: string; pos: [number, number]; icon?: L.DivIcon }[];
      majorTicks: [[number, number], [number, number]][];
      mediumTicks: [[number, number], [number, number]][];
      minorTicks: [[number, number], [number, number]][];
      northPointerPos: [number, number];
      northPointerIcon?: L.DivIcon;
      northLabelIcon?: L.DivIcon;
    }>();

    const assetsToProcess = activeDirectionFinderAssetsRef.current || activeDirectionFinderAssets;
    assetsToProcess.forEach((asset) => {
      const nominalRadiusM = getAssetCircleRadiusMeters(asset);
      if (!nominalRadiusM || nominalRadiusM <= 0) return;
      const key = asset.id || asset.name || `${asset.latitude}-${asset.longitude}`;
      const scaleFactor = dfCircleScaleFactors.get(key) ?? 1;
      const radiusM = nominalRadiusM * scaleFactor;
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

      const northLabelIcon = L.divIcon({
        className: "",
        html: `<div style="color: #f8fafc; font-weight: 700; font-size: 11px; font-family: monospace; white-space: nowrap; text-align: center;">0°</div>`,
        iconSize: [26, 18],
        iconAnchor: [13, 9],
      });

      if (visibilityMode === "LOW") {
        geomMap.set(key, {
          visibilityMode,
          degreeLabels: [],
          cardinalLabels: [],
          majorTicks: [],
          mediumTicks: [],
          minorTicks: [],
          northPointerPos: [center[0], center[1]],
          northLabelIcon,
        });
        return;
      }

      // Filter intermediate degree labels in MEDIUM zoom mode
      const activeDegreeHeadings =
        visibilityMode === "MEDIUM"
          ? COMPASS_DEGREE_HEADINGS.filter((h) => h % 90 === 0)
          : COMPASS_DEGREE_HEADINGS;

      // Degree labels: 270° uses 0.66R; 0°/90°/180° use 0.71R
      const degreeLabels = activeDegreeHeadings.map((heading) => {
        let offsetMultiplier = 0.81;
        if (heading === 270) {
          offsetMultiplier = 0.66;
        } else if (heading % 90 === 0) {
          offsetMultiplier = 0.71;
        }
        const label = `${heading}°`;
        return {
          heading,
          label,
          pos: destinationPointFromBearing(center, heading, radiusM * offsetMultiplier),
          icon: L.divIcon({
            className: "",
            html: `<div style="color: #f8fafc; font-weight: 700; font-size: 11px; font-family: monospace; white-space: nowrap; text-align: center;">${label}</div>`,
            iconSize: [30, 18],
            iconAnchor: [15, 9],
          }),
        };
      });

      // Cardinal labels: N(0), E(90), S(180), W(270) moved inward slightly
      const cardinalLabels = COMPASS_CARDINAL_HEADINGS.map(({ heading, label }) => ({
        heading,
        label,
        pos: destinationPointFromBearing(center, heading, radiusM * 0.88),
        icon: L.divIcon({
          className: "",
          html: `<div style="color: #FF3B30; font-weight: 900; font-size: 18px; white-space: nowrap; text-align: center; font-family: monospace, sans-serif; letter-spacing: 1px;">${label}</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        }),
      }));

      // Tactical North Pointer above 0°
      const northPointerPos = destinationPointFromBearing(center, 0, radiusM * 1.05);
      const northPointerIcon = L.divIcon({
        className: "",
        html: `<div style="display: flex; align-items: center; justify-content: center; width: 16px; height: 22px;"><svg viewBox="0 0 16 22" width="14" height="20" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M7 0L14 11L7 22L0 11L7 0Z" fill="#18181b" stroke="#cbd5e1" stroke-width="1.5"/><path d="M7 4L10 11L7 18L4 11L7 4Z" fill="#f8fafc" opacity="0.6"/></svg></div>`,
        iconSize: [16, 22],
        iconAnchor: [8, 11],
      });

      // Tactical Compass Perimeter Ticks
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

      geomMap.set(key, {
        visibilityMode,
        degreeLabels,
        cardinalLabels,
        majorTicks,
        mediumTicks,
        minorTicks,
        northPointerPos,
        northPointerIcon,
        northLabelIcon,
      });
    });

    return geomMap;
  }, [showAssets, showRangeOverlays, showTriangulationOverlay, activeDfGeometryFingerprint, COMPASS_DEGREE_HEADINGS, COMPASS_CARDINAL_HEADINGS, mapZoom, dfCircleScaleFactors]);

  console.log("STATIONS:", stations);
  return (
    <div
      style={
        isFullscreen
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
      <AssetMapFilterSidebar
        assets={
          showOnlyDirectionFinders
            ? (assets || []).filter((a) => (a.type || "").toUpperCase() === "DIRECTION_FINDER")
            : (assets || [])
        }
        searchText={searchText}
        setSearchText={setSearchText}
        selectedTypes={selectedTypes}
        setSelectedTypes={setSelectedTypes}
        selectedStatuses={selectedStatuses}
        setSelectedStatuses={setSelectedStatuses}
        onlyLocatedAssets={onlyLocatedAssets}
        setOnlyLocatedAssets={setOnlyLocatedAssets}
        isDfIntelligence={isDfIntelligence}

        latitude={latitude}
        setLatitude={setLatitude}

        longitude={longitude}
        setLongitude={setLongitude}

        radius={radius}
        setRadius={setRadius}

        filteredCount={filteredAssets.length}
        isDark={isDark}
      />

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
    setLatitude={setLatitude}
    setLongitude={setLongitude}
    setRadius={setRadius}
  />

<MapFlyTo location={focusLocation} />

        <RFHeatmap
          points={heatPoints}
        />
        <MapCenterController
          center={mapCenter}
          onZoomChange={setMapZoom}
          shouldFollowCenter={!hasSavedView}
          focusLocation={focusLocation}
          resetCounter={resetCounter}
        />
        <MapResetController
          center={mapCenter}
          fitPoints={resetFitPoints}
          savedView={savedView}
          resetCounter={resetCounter}
        />
        <MapResizeController />
        <MousePositionTracker onPositionChange={setMousePosition} />
        <MapViewportTracker onViewChange={setCurrentView} />
        <AttributionPrefixController />
        <MapRefCapture mapRef={mapRef} />
        <DrawMeasureControl
          polygonColor={polygonColor}
          polylineColor={polylineColor}
          circleColor={circleColor}
          showNodeLabels={showNodeLabels}
          onActiveShapeChange={handleActiveShapeChange}
          onDrawControlReady={handleDrawControlReady}
        />
        <ScaleControl position="bottomleft" />

        {children}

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
            subdomains={selectedBaseMap.subdomains}
            maxZoom={selectedBaseMap.maxZoom}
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
          filteredAssets.map((asset) => {
            // CRITICAL FIX
            if (!Number.isFinite(asset.latitude) || !Number.isFinite(asset.longitude)) {
              console.warn("❌ Skipping invalid asset:", asset);
              return null;
            }

            const assetTypeKey = (asset.type ?? "UNKNOWN").trim().toUpperCase();
            const isDfActive =
              assetTypeKey === "DIRECTION_FINDER" &&
              activeDirectionFinderAssets.some(
                (a) => a === asset || (a.id && a.id === asset.id) || (a.name && a.name === asset.name),
              );
            const displayStatus =
              assetTypeKey === "DIRECTION_FINDER"
                ? (isDfActive ? "ACTIVE" : "INACTIVE")
                : asset.status;

            const jammerLifecycleState =
              jammerLifecycleByAssetId[asset.id] ?? "ACTIVE_SERVICE";
            const isJammer = assetTypeKey === "JAMMER";
            const isJamming = jammerLifecycleState.toUpperCase() === "JAMMING";
            const actionPending = jammerActionInProgressId === asset.id;
            const markerStatus =
              isJammer && isJamming ? "JAMMING" : displayStatus;

            const baseAssetSettings = getAssetTypeSettings(asset.type);
            const overrideColor = assetIconColorOverrides[assetTypeKey];

            const assetSettings = {
              ...baseAssetSettings,
              markerColor:
                overrideColor ??
                (assetTypeKey === "DIRECTION_FINDER"
                  ? dfRangeColor
                  : baseAssetSettings.markerColor),
            } as AssetTypeSettings;

            const jammerControl =
              jammerControlByAssetId[asset.id] ??
              DEFAULT_JAMMER_POPUP_CONTROL_STATE;

            return (
              <Fragment key={asset.id}>
                <Marker
                  key={asset.id}
                  position={[asset.latitude, asset.longitude]}
                  icon={buildAssetIcon(assetSettings, markerStatus, mapZoom, asset.type, asset.bearing_deg ?? undefined)}
                  zIndexOffset={highlightedAssetId === asset.id ? 1000 : 0}
                >
                  <Popup className={isJammer ? "jammer-flash-popup" : undefined}>
                    <div
                      style={{
                        minWidth: isJammer ? 280 : 200,
                        color: "#f8fafc",
                        fontFamily: "'Inter', 'Segoe UI', sans-serif",
                        background: "rgba(15, 23, 42, 0.95)", // Deep navy glass effect
                        padding: "12px",
                        borderRadius: "8px",
                        boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.5)",
                        border: "1px solid rgba(56, 189, 248, 0.3)",
                      }}
                    >
                      {/* Header Section */}
                      <div
                        style={{
                          marginBottom: "10px",
                          borderBottom: "1px solid rgba(56, 189, 248, 0.2)",
                          paddingBottom: "8px",
                        }}
                      >
                        <strong
                          style={{
                            color: "#38bdf8",
                            fontSize: "15px",
                            letterSpacing: "0.5px",
                            textTransform: "uppercase",
                          }}
                        >
                          {asset.name}
                        </strong>
                      </div>

                      {/* Metadata Grid */}
                      <div style={{ display: "grid", gap: "6px" }}>
                        <div
                          style={{
                            fontSize: "12px",
                            display: "flex",
                            justifyContent: "space-between",
                          }}
                        >
                          <span style={{ color: "#94a3b8" }}>Type:</span>
                          <span style={{ fontWeight: 500 }}>
                            {asset.type ?? "UNKNOWN"}
                          </span>
                        </div>

                        <div
                          style={{
                            fontSize: "12px",
                            display: "flex",
                            justifyContent: "space-between",
                          }}
                        >
                          <span style={{ color: "#94a3b8" }}>Status:</span>
                          <span
                            style={{
                              color:
                                displayStatus === "ACTIVE" ? "#4ade80" : "#fb7185",
                              fontWeight: "bold",
                              fontSize: "11px",
                              background:
                                displayStatus === "ACTIVE"
                                  ? "rgba(74, 222, 128, 0.1)"
                                  : "rgba(251, 113, 133, 0.1)",
                              padding: "1px 6px",
                              borderRadius: "10px",
                            }}
                          >
                            {displayStatus}
                          </span>
                        </div>

                        <div
                          style={{
                            fontSize: "12px",
                            display: "flex",
                            justifyContent: "space-between",
                          }}
                        >
                          <span style={{ color: "#94a3b8" }}>Profile:</span>
                          <span style={{ color: "#e2e8f0" }}>
                            {assetSettings.label}
                          </span>
                        </div>


                        <div style={{ fontSize: "12px", display: "flex", justifyContent: "space-between" }}>
                          <span style={{ color: "#94a3b8" }}>Lat:</span>
                          <span style={{ color: "#e2e8f0" }}>{asset.latitude?.toFixed(6) ?? "—"}</span>
                        </div>

                        <div style={{ fontSize: "12px", display: "flex", justifyContent: "space-between" }}>
                          <span style={{ color: "#94a3b8" }}>Lon:</span>
                          <span style={{ color: "#e2e8f0" }}>{asset.longitude?.toFixed(6) ?? "—"}</span>
                        </div>

                        <div style={{ fontSize: "12px", display: "flex", justifyContent: "space-between" }}>
                          <span style={{ color: "#94a3b8" }}>FOV:</span>
                          <span style={{ color: "#e2e8f0" }}>{asset.fov_deg != null ? `${asset.fov_deg}°` : "—"}</span>
                        </div>

                        <div style={{ fontSize: "12px", display: "flex", justifyContent: "space-between" }}>
                          <span style={{ color: "#94a3b8" }}>Created:</span>
                          <span style={{ color: "#e2e8f0" }}>
                            {asset.created_at ? new Date(asset.created_at).toLocaleString() : "—"}
                          </span>
                        </div>


                        {isJammer && (
                          <div
                            style={{
                              fontSize: "11px",
                              fontWeight: "bold",
                              marginTop: "4px",
                              color: isJamming ? "#f87171" : "#38bdf8",
                              display: "flex",
                              alignItems: "center",
                              gap: "4px",
                            }}
                          >
                            <span
                              style={{
                                width: "6px",
                                height: "6px",
                                borderRadius: "50%",
                                background: isJamming ? "#f87171" : "#38bdf8",
                                boxShadow: isJamming ? "0 0 8px #ef4444" : "none",
                              }}
                            />
                            State: {jammerLifecycleState}
                          </div>
                        )}
                      </div>

                      {/* Controls Section */}
                      {isJammer && onJammerToggle && (
                        <div
                          style={{
                            marginTop: 12,
                            display: "grid",
                            gap: 10,
                            borderTop: "1px solid rgba(56, 189, 248, 0.2)",
                            paddingTop: 12,
                          }}
                        >
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "1fr 1fr",
                              gap: 8,
                            }}
                          >
                            <label
                              style={{
                                display: "grid",
                                gap: 4,
                                fontSize: 10,
                                color: "#94a3b8",
                                textTransform: "uppercase",
                              }}
                            >
                              Module
                              <select
                                style={{
                                  background: "#1e293b",
                                  color: "#f8fafc",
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

                            <label
                              style={{
                                display: "grid",
                                gap: 4,
                                fontSize: 10,
                                color: "#94a3b8",
                                textTransform: "uppercase",
                              }}
                            >
                              Freq (MHz)
                              <input
                                style={{
                                  background: "#1e293b",
                                  color: "#f8fafc",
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

                          <label
                            style={{
                              display: "grid",
                              gap: 4,
                              fontSize: 10,
                              color: "#94a3b8",
                              textTransform: "uppercase",
                            }}
                          >
                            Jamming Code
                            <select
                              style={{
                                background: "#1e293b",
                                color: "#f8fafc",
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
                                <option
                                  key={option.code}
                                  value={String(option.code)}
                                >
                                  {option.code} - {option.name}
                                </option>
                              ))}
                            </select>
                          </label>

                          <button
                            type="button"
                            onClick={() => {
                              if (isJamming) {
                                onJammerToggle(asset.id, "stop");
                                return;
                              }
                              const parsedFrequency =
                                jammerControl.frequency.trim()
                                  ? Number(jammerControl.frequency)
                                  : undefined;
                              onJammerToggle(asset.id, "start", {
                                moduleId: Number(jammerControl.moduleId),
                                jammingCode: Number(jammerControl.jammingCode),
                                frequency: Number.isFinite(
                                  parsedFrequency as number,
                                )
                                  ? parsedFrequency
                                  : undefined,
                                gain: Number(jammerControl.gain),
                              });
                            }}
                            disabled={actionPending}
                            style={{
                              marginTop: 4,
                              padding: "8px",
                              borderRadius: 4,
                              border: "none",
                              background: isJamming
                                ? "linear-gradient(to right, #ef4444, #b91c1c)"
                                : "linear-gradient(to right, #0ea5e9, #2563eb)",
                              color: "#ffffff",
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
                </Fragment>
              );
            })}

        {showAssets &&
          showRangeOverlays &&
          [...activeDirectionFinderAssets]
            .filter((asset) => !["INACTIVE", "OFFLINE", "DISABLED"].includes(String(asset.status ?? "").toUpperCase()))
            .sort((a, b) => {
              const aKey = a.id || a.name || `${a.latitude}-${a.longitude}`;
              const bKey = b.id || b.name || `${b.latitude}-${b.longitude}`;
              const aStyle = dfClusterVisualStyles.get(aKey);
              const bStyle = dfClusterVisualStyles.get(bKey);
              if (!aStyle?.isClustered && !bStyle?.isClustered) return 0;

              const isSelected = (asset: any) => {
                const sid = asset.id || asset.name || "";
                return (
                  (highlightedAssetId && (highlightedAssetId === sid || highlightedAssetId === asset.id)) ||
                  (highlightedDfSensorId && (highlightedDfSensorId === sid || highlightedDfSensorId === asset.id)) ||
                  (selectedSystems && selectedSystems.length > 0 && (selectedSystems.includes(sid) || selectedSystems.includes(asset.id || "")))
                );
              };
              const aSel = isSelected(a) ? 1 : 0;
              const bSel = isSelected(b) ? 1 : 0;
              return aSel - bSel;
            })
            .map((asset) => {
              const nominalRadiusM = getAssetCircleRadiusMeters(asset);
              const key = asset.id || asset.name || `${asset.latitude}-${asset.longitude}`;
              const scaleFactor = dfCircleScaleFactors.get(key) ?? 1;
              const radiusM = nominalRadiusM ? nominalRadiusM * scaleFactor : null;
              const compassGeom = dfCompassGeometry.get(key);
              const isTacticalCompass = showTriangulationOverlay && compassGeom && compassGeom.visibilityMode !== "LOW";
              const isLightMode = mode === "light";
              const defaultTacticalFillColor = isLightMode ? "#1e40af" : "#000000";
              const defaultTacticalOpacity = isLightMode ? 0.26 : 0.30;

              const style = dfClusterVisualStyles.get(key);
              const fillColor = isTacticalCompass
                ? (style?.fillColor ?? defaultTacticalFillColor)
                : dfRangeColor;
              const fillOpacity = isTacticalCompass
                ? (style?.fillOpacity ?? defaultTacticalOpacity)
                : 0.08;

              return radiusM ? (
                <Circle
                  key={`df-circle-${asset.id}`}
                  center={[asset.latitude, asset.longitude]}
                  radius={radiusM}
                  pathOptions={{
                    color: dfRangeColor,
                    weight: 2,
                    fillColor,
                    fillOpacity,
                  }}
                />
              ) : null;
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
                    {resolveAlertRecordTitle(alert)}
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
                    {resolveAlertRecordTitle(alert)}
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
          visibleTriangulation?.rays.map((ray) => {
            const pwr =
              typeof (ray as any).power === "number"
                ? (ray as any).power
                : latestBySystem[ray.source_id]?.power;
            const style = getBearingStyleFromPower(
              pwr,
              Math.min(5.4, 3.2 * lowZoomStyleScale),
              0.9,
            );

            return (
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
                    interactive: false,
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
                    weight: style.weight,
                    dashArray: "8 6",
                    opacity: style.opacity,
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
            );
          })}

        {/* Backend intersections are unified inside lobIntersections for consistent single-source interactive markers */}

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
          triangulationPolygon.length > 2 && (
            <Polygon
              positions={triangulationPolygon}
              pathOptions={{
                color: "#22c55e",
                weight: Math.min(3.8, 2.4 * lowZoomStyleScale),
                dashArray: "11 7",
                fillOpacity: 0.16,
                interactive: false,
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
              interactive: false,
            }}
          />
        )}
        {/* DF BEARING LINES (NEW) */}
        {showTriangulationOverlay &&
          visibleDfBearingLines &&
          visibleDfBearingLines.map((line) => {
            const color = getColorFromId(line.key); // 👈 ADD THIS
            const style = getBearingStyleFromPower(line.power, 4, 0.95);

            return (
              <Polyline
                key={line.key}
                positions={line.positions}
                pathOptions={{
                  color, //  USE THIS
                  weight: style.weight,
                  dashArray: "10 6",
                  opacity: style.opacity,
                  interactive: false,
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
              bubbleEvents={false}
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
            </CircleMarker>
          ))}
        {/* DOA ANGLE VISUALIZATION (INSIDE DF CIRCLES) */}
        {showAssets &&
          showRangeOverlays &&
          showTriangulationOverlay &&
          activeDirectionFinderAssets
            .filter((asset) => !["INACTIVE", "OFFLINE", "DISABLED"].includes(String(asset.status ?? "").toUpperCase()))
            .map((asset) => {
              const nominalRadiusM = getAssetCircleRadiusMeters(asset);
              if (!nominalRadiusM || nominalRadiusM <= 0) return null;
              const scaleFactor = dfCircleScaleFactors.get(asset.id || asset.name || `${asset.latitude}-${asset.longitude}`) ?? 1;
              const radiusM = nominalRadiusM * scaleFactor;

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

              const isDoaValid =
                typeof rawDoa === "number" && !isNaN(rawDoa);

              if (!isDoaValid) return null;

              const isNegativeDoa = rawDoa < 0;
              const doa = isNegativeDoa ? rawDoa : ((rawDoa % 360) + 360) % 360;

              // 2. DOA Angle Arc (clockwise from North to Existing LOB)
              const arcPositions: [number, number][] = [];
              const arcRadiusM = radiusM * 0.35;
              if (doa !== null) {
                const steps = Math.max(15, Math.ceil(Math.abs(doa) / 3));
                for (let i = 0; i <= steps; i++) {
                  const angle = (i / steps) * doa;
                  arcPositions.push(
                    destinationPointFromBearing(center, angle, arcRadiusM),
                  );
                }
              }

              // 3. DOA Degree Label (outside DF circle along the bearing line after circle boundary & arrow)
              const labelRadiusM = radiusM * 1.12;
              const circumferencePos =
                doa !== null
                  ? destinationPointFromBearing(center, doa, labelRadiusM)
                  : null;
              const doaLabelText =
                doa !== null
                  ? Number.isInteger(doa)
                    ? `${doa}°`
                    : `${Number(doa.toFixed(1))}°`
                  : "";

              const compassGeom = dfCompassGeometry.get(asset.id || asset.name || `${asset.latitude}-${asset.longitude}`);
              const doaLabelPos = circumferencePos;
              const doaLabelAnchor: [number, number] = [21, 10];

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

              const assetKey = asset.id || asset.name || `${asset.latitude}-${asset.longitude}`;
              let cachedDoaIcons = doaIconCacheRef.current.get(assetKey);
              if (
                !cachedDoaIcons ||
                cachedDoaIcons.doa !== doa ||
                cachedDoaIcons.doaColor !== doaColor ||
                cachedDoaIcons.doaLabelText !== doaLabelText
              ) {
                cachedDoaIcons = {
                  doa,
                  doaColor,
                  doaLabelText,
                  labelIcon:
                    doa !== null && doaLabelPos
                      ? L.divIcon({
                        className: "",
                        html: `<div style="color: #ef4444; font-weight: 800; font-size: 12px; background: rgba(255, 255, 255, 0.95); padding: 1px 6px; border-radius: 4px; border: 1.5px solid #f87171; box-shadow: 0 1px 3px rgba(0,0,0,0.25); white-space: nowrap; text-align: center;">${doaLabelText}</div>`,
                        iconSize: [42, 20],
                        iconAnchor: doaLabelAnchor,
                      })
                      : undefined,
                  arrowIcon:
                    doa !== null && doaArrowEnd
                      ? L.divIcon({
                        className: "",
                        html: `<div style="display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; transform: rotate(${doa}deg); transform-origin: center center;"><svg viewBox="0 0 22 22" width="20" height="20" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M11 2L18 19L11 15L4 19L11 2Z" fill="${doaColor}" stroke="#18181b" stroke-width="1.5" stroke-linejoin="round"/></svg></div>`,
                        iconSize: [22, 22],
                        iconAnchor: [11, 11],
                      })
                      : undefined,
                };
                doaIconCacheRef.current.set(assetKey, cachedDoaIcons);
              }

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
                  {(!compassGeom || compassGeom.visibilityMode !== "LOW") && compassGeom && compassGeom.northLabelIcon && (
                    <Marker
                      position={northLabelPos}
                      icon={compassGeom.northLabelIcon}
                      interactive={false}
                    />
                  )}

                  {/* Red DOA Arc */}
                  {doa !== null && arcPositions.length > 1 && (
                    <Polyline
                      positions={arcPositions}
                      pathOptions={{
                        color: isNegativeDoa ? "#ef4444" : dfRangeColor,
                        weight: 3.5,
                        opacity: 0.95,
                        lineCap: "round",
                        lineJoin: "round",
                        interactive: false,
                      }}
                    />
                  )}

                  {/* DOA Degree Label */}
                  {doa !== null && doaLabelPos && cachedDoaIcons.labelIcon && (
                    <Marker
                      position={doaLabelPos}
                      icon={cachedDoaIcons.labelIcon}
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
                  {compassGeom && compassGeom.northPointerPos && compassGeom.northPointerPos[0] !== 0 && compassGeom.northPointerIcon && (
                    <Marker
                      position={compassGeom.northPointerPos}
                      icon={compassGeom.northPointerIcon}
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
                  {doa !== null && doaArrowEnd && (!compassGeom || compassGeom.visibilityMode !== "LOW") && cachedDoaIcons.arrowIcon && (
                    <Marker
                      position={doaArrowEnd}
                      icon={cachedDoaIcons.arrowIcon}
                      interactive={false}
                    />
                  )}

                  {/* ── VISUAL COMPASS MARKINGS (DEGREE LABELS & CARDINALS) ── */}
                  {compassGeom &&
                    compassGeom.degreeLabels.map((item) => item.icon && (
                      <Marker
                        key={`compass-deg-${asset.id}-${item.heading}`}
                        position={item.pos}
                        icon={item.icon}
                        interactive={false}
                      />
                    ))}

                  {compassGeom &&
                    compassGeom.cardinalLabels.map((item) => item.icon && (
                      <Marker
                        key={`compass-cardinal-${asset.id}-${item.heading}`}
                        position={item.pos}
                        icon={item.icon}
                        interactive={false}
                      />
                    ))}
                </Fragment>
              );
            })}
        {/* DF SENSOR MARKERS */}
        {dfSensorMarkers &&
          dfSensorMarkers.map((sensor) => {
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
                    <br />
                    Power: {sensor.power.toFixed(1)} dBm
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

            const color = shouldBlink && !fenceBlinkTick ? "#7f1d1d" : baseColor;
            const opacity = shouldBlink && !fenceBlinkTick ? 0.35 : 1;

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
          const radarAssets = visibleAssets.filter(
            a => (a.type ?? "").toUpperCase() === "RADAR" &&
              Number.isFinite(a.latitude) &&
              Number.isFinite(a.longitude) &&
              (a.range_m ?? 0) > 0
          );

          const nowTs = Date.now();

          return radarTracks
            .filter(t => {
              if (!Number.isFinite(t.lat) || !Number.isFinite(t.lon) || t.lat === 0 || t.lon === 0) return false;
              if (radarAssets.length === 0) return false;
              return radarAssets.some(radar => {
                const dx = (t.lon - radar.longitude) * 111320 * Math.cos(radar.latitude * Math.PI / 180);
                const dy = (t.lat - radar.latitude) * 111320;
                const dist = Math.sqrt(dx * dx + dy * dy);
                return dist <= (radar.range_m ?? 0);
              });
            })
            .map((track) => {
              const threat = (track.threatLevel ?? "LOW").toUpperCase();
              const radarId = (track as any).radarId ?? "RADAR_1";
              const color =
                threat === "CRITICAL" ? "#ef4444"
                  : threat === "HIGH" ? "#f97316"
                    : threat === "MEDIUM" ? "#eab308"
                      : RADAR_COLORS[radarId] ?? "#00e5ff";

              // Heading line endpoint
              const headingRad = ((track.heading ?? 0) - 90) * Math.PI / 180;
              const lineEnd: [number, number] = [
                track.lat + Math.cos(headingRad) * 0.0001,
                track.lon + Math.sin(headingRad) * 0.0001,
              ];

              // Trail — sirf duration window ke andar wale points
              const rawPath = (track.path as unknown as [number, number, number][]) ?? [];
              console.log("[MAPVIEW TRAIL]", track.id, "path:", rawPath.length, "sample:", rawPath[0]);

              const nowCheck = Date.now();
              const trailPositions: [number, number][] = radarTrailDurationMs === 0
                ? []
                : rawPath
                  .filter(([, , ts]) => {
                    const age = nowCheck - ts;
                    return age >= 0 && age <= radarTrailDurationMs;
                  })
                  .map(([lat, lon]) => [lat, lon] as [number, number]);
              console.log("[FILTER]", track.id, "total:", rawPath.length, "filtered:", trailPositions.length, "duration:", radarTrailDurationMs, "oldest age:", rawPath.length ? nowCheck - rawPath[0][2] : "N/A");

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
                        minWidth: 180,
                        color: "#f8fafc",
                        background: "rgba(15,23,42,0.96)",
                        padding: "10px 12px",
                        borderRadius: 8,
                        border: `1px solid ${color}55`,
                      }}>
                        <div style={{ fontWeight: 700, color, marginBottom: 6, fontSize: 13 }}>
                          {track.id}
                        </div>
                        <div style={{ fontSize: 11 }}>Radar: {radarId}</div>
                        <div style={{ fontSize: 11 }}>Type: {track.classification?.signalType ?? "DRONE"}</div>
                        <div style={{ fontSize: 11 }}>Threat: {threat}</div>
                        <div style={{ fontSize: 11 }}>Speed: {track.speed?.toFixed(1)} km/h</div>
                        <div style={{ fontSize: 11 }}>Alt: {track.altitude?.toFixed(0)} m</div>
                        <div style={{ fontSize: 11 }}>Confidence: {((track.confidence ?? 0) * 100).toFixed(0)}%</div>
                        <div style={{ fontSize: 11 }}>Lat: {track.lat.toFixed(5)}</div>
                        <div style={{ fontSize: 11 }}>Lon: {track.lon.toFixed(5)}</div>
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
                    {resolveAlertRecordTitle(alert)}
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
                    {resolveAlertRecordTitle(alert)}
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

      {/* --- TACTICAL GLASS TOOLBAR (TOP HORIZONTAL) --- */}
      {/* <div
        style={{
          position: "absolute",
          left: 16,
          top: 16,
          zIndex: 1000,
          display: "flex",
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 8,
          padding: "8px 12px",
          borderRadius: "16px",
          background: "rgba(15, 23, 42, 0.7)",
          backdropFilter: "blur(12px)",
          border: "1px solid rgba(56, 189, 248, 0.3)",
          boxShadow: "0 10px 25px rgba(0,0,0,0.3)",
        }}
      > */}
      <button
        type="button"
        title={toolbarVisible ? "Hide toolbar" : "Show toolbar"}
        onClick={() => setToolbarVisible((v) => !v)}
        style={{
          position: "absolute",
          right: 16,
          top: 16,
          zIndex: 1001,
          width: 28,
          height: 28,
          borderRadius: "8px",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(15, 23, 42, 0.85)",
          backdropFilter: "blur(12px)",
          border: "1px solid rgba(56, 189, 248, 0.4)",
          color: "#38bdf8",
          fontSize: 14,
          fontWeight: 700,
          lineHeight: 1,
          boxShadow: "0 6px 16px rgba(0,0,0,0.3)",
        }}
      >
        {TOGGLE_SYMBOL_STYLE === "plusminus"
          ? (toolbarVisible ? "-" : "+")
          : (toolbarVisible
            ? (TOOLBAR_DIRECTION === "row" ? "-" : "▼")
            : (TOOLBAR_DIRECTION === "row" ? "+" : "▲"))}
      </button>

      {/* Invisible overlay for closing alert dropdown when clicking outside */}
      {isAlertDropdownOpen && (
        <div
          onClick={() => setIsAlertDropdownOpen(false)}
          style={{
            position: "fixed",
            top: 0, left: 0, right: 0, bottom: 0,
            zIndex: 999
          }}
        />
      )}

      {/* --- TACTICAL GLASS TOOLBAR --- */}
      {toolbarVisible && (
        <div
          ref={toolbarRef}
          style={{
            position: "absolute",
            left: 16,
            top: 16,
            zIndex: 1000,
            display: "flex",
            flexDirection: TOOLBAR_DIRECTION,
            flexWrap: TOOLBAR_DIRECTION === "row" ? "wrap" : "nowrap",
            gap: 8,
            padding: "8px 12px",
            borderRadius: "16px",
            background: "rgba(15, 23, 42, 0.7)",
            backdropFilter: "blur(12px)",
            border: "1px solid rgba(56, 189, 248, 0.3)",
            boxShadow: "0 10px 25px rgba(0,0,0,0.3)",
          }}
        >
          {[
            {
              icon: Save,
              title: "Save View",
              onClick: () => currentView && setSavedView(currentView),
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
            // {
            //   icon: CircleIcon,
            //   title: "Coverage",
            //   onClick: () => setShowRangeOverlays(!showRangeOverlays),
            //   active: showRangeOverlays,
            //   color: "#38bdf8",
            // },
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
            {
              icon: Layers,
              title: "Map Layers",
              onClick: () => setShowBaseMapSelector(!showBaseMapSelector),
              active: showBaseMapSelector,
            },
          ].map((btn, idx) => (
            <div key={idx} style={{ position: "relative", display: "flex" }}>
              <button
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

              {/* Time Range Popover for Alerts Button */}
              {btn.title === "Alerts" && isAlertDropdownOpen && (
                <div
                  style={{
                    position: "absolute",
                    top: "100%",
                    left: "50%",
                    transform: "translateX(-50%)",
                    marginTop: 8,
                    width: 120,
                    background: "rgba(15,23,42,.98)",
                    border: "1px solid rgba(56, 189, 248, 0.3)",
                    borderRadius: 10,
                    boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
                    padding: "4px",
                    zIndex: 2000,
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  {["15s", "30s", "60s", "All", "Off"].map((option) => {
                    const isSelected = option === "Off" ? !showAlerts : (showAlerts && timeRange === option);
                    return (
                      <div
                        key={option}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (option === "Off") {
                            setShowAlerts(false);
                            setIsAlertDropdownOpen(false);
                          } else {
                            setTimeRange(option as TimeRange);
                            setShowAlerts(true);
                          }
                        }}
                        style={{
                          padding: "8px 12px",
                          borderRadius: 6,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          background: isSelected ? "rgba(255,255,255,.05)" : "transparent",
                        }}
                      >
                        <span style={{ fontSize: 13, fontWeight: 600, color: "#f8fafc" }}>{option}</span>
                        {isSelected && <Check size={14} color="#38bdf8" />}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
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
          ].map(({ icon: Icon, title, tool }) => (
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
        </div>
      )}

      {/* Radar Trail Duration Control */}
      {!hideToolbar && (
        <div
          style={{
            position: "absolute",
            left: 16,
            top: 64,
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 10px",
            borderRadius: "10px",
            background: "rgba(15, 23, 42, 0.7)",
            backdropFilter: "blur(12px)",
            border: "1px solid rgba(56, 189, 248, 0.3)",
            fontSize: 11,
          }}
        >
          <span style={{ color: "#94a3b8", whiteSpace: "nowrap" }}>Trail:</span>
          <select
            value={radarTrailDurationMs}
            onChange={(e) => setRadarTrailDurationMs(Number(e.target.value))}
            style={{
              background: "#1e293b",
              color: "#f8fafc",
              border: "1px solid #334155",
              borderRadius: 4,
              padding: "2px 6px",
              fontSize: 11,
              cursor: "pointer",
            }}
          >
            <option value={15000}>15s</option>
            <option value={30000}>30s</option>
            <option value={60000}>60s</option>
            <option value={0}>Off</option>
          </select>
        </div>
      )}

      {!hideToolbar && showColorPanel && (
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
      {/* --- FLOATING STATUS BAR (BOTTOM LEFT) --- */}
      <div
        style={{
          position: "absolute",
          left: 115,
          bottom: 15,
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

      {/* ── DF INFORMATION FLOATING TOGGLE BUTTON & PANEL ── */}
      {directionFinderAssets && directionFinderAssets.length > 0 && (
        <>
          {/* Floating Toggle Button */}
          <button
            type="button"
            onClick={() => setShowDfInfoPanel((prev) => !prev)}
            title="Toggle DF Information Panel"
            style={{
              position: "absolute",
              right: "clamp(10px, 1.8vw, 24px)",
              bottom: isFullscreen
                ? "clamp(30px, 4vh, 40px)"
                : "calc(clamp(30px, 4vh, 40px) + clamp(40px, 4.5vw, 56px) + 14px)",
              zIndex: 1000,
              background: showDfInfoPanel
                ? "rgba(0, 229, 255, 0.25)"
                : "rgba(11, 26, 46, 0.88)",
              backdropFilter: "blur(10px)",
              WebkitBackdropFilter: "blur(10px)",
              border: showDfInfoPanel
                ? "1px solid rgba(0, 229, 255, 0.8)"
                : "1px solid rgba(0, 229, 255, 0.35)",
              borderRadius: "20px",
              boxShadow: showDfInfoPanel
                ? "0 0 16px rgba(0, 229, 255, 0.35), 0 4px 12px rgba(0, 0, 0, 0.4)"
                : "0 4px 14px rgba(0, 0, 0, 0.35), 0 0 10px rgba(0, 229, 255, 0.12)",
              padding: "6px 14px",
              color: showDfInfoPanel ? "#ffffff" : "#00e5ff",
              fontFamily: "system-ui, -apple-system, sans-serif",
              fontSize: "12px",
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: "7px",
              cursor: "pointer",
              transition: "all 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
              outline: "none",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = showDfInfoPanel
                ? "rgba(0, 229, 255, 0.35)"
                : "rgba(11, 26, 46, 0.95)";
              e.currentTarget.style.borderColor = "rgba(0, 229, 255, 0.8)";
              e.currentTarget.style.boxShadow = "0 0 18px rgba(0, 229, 255, 0.4), 0 4px 14px rgba(0, 0, 0, 0.5)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = showDfInfoPanel
                ? "rgba(0, 229, 255, 0.25)"
                : "rgba(11, 26, 46, 0.88)";
              e.currentTarget.style.borderColor = showDfInfoPanel
                ? "1px solid rgba(0, 229, 255, 0.8)"
                : "rgba(0, 229, 255, 0.35)";
              e.currentTarget.style.boxShadow = showDfInfoPanel
                ? "0 0 16px rgba(0, 229, 255, 0.35), 0 4px 12px rgba(0, 0, 0, 0.4)"
                : "0 4px 14px rgba(0, 0, 0, 0.35), 0 0 10px rgba(0, 229, 255, 0.12)";
            }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
            <span>DF Info</span>
            {activeDirectionFinderAssets.length > 0 && (
              <span
                style={{
                  background: "rgba(0, 255, 156, 0.18)",
                  color: "#00ff9c",
                  fontSize: "10px",
                  fontWeight: 700,
                  padding: "1px 6px",
                  borderRadius: "10px",
                  border: "1px solid rgba(0, 255, 156, 0.35)",
                }}
              >
                {activeDirectionFinderAssets.length}
              </span>
            )}
          </button>

          {/* Dismissible Floating Panel */}
          <div
            style={{
              position: "absolute",
              right: "clamp(10px, 1.8vw, 24px)",
              bottom: isFullscreen
                ? "calc(clamp(30px, 4vh, 40px) + 40px + 52px)"
                : "calc(clamp(30px, 4vh, 40px) + clamp(40px, 4.5vw, 56px) + 54px + 52px)",
              width: "clamp(280px, 22vw, 320px)",
              maxHeight: "clamp(260px, 45vh, 420px)",
              background: "rgba(11, 26, 46, 0.88)",
              backdropFilter: "blur(10px)",
              WebkitBackdropFilter: "blur(10px)",
              border: "1px solid rgba(0, 229, 255, 0.25)",
              borderRadius: "8px",
              boxShadow: "0 8px 32px rgba(0, 0, 0, 0.4), 0 0 15px rgba(0, 229, 255, 0.1)",
              padding: "10px 12px",
              zIndex: 1000,
              color: "#d7f3ff",
              fontFamily: "system-ui, -apple-system, sans-serif",
              fontSize: "12px",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
              pointerEvents: showDfInfoPanel ? "auto" : "none",
              overflow: "hidden",
              opacity: showDfInfoPanel ? 1 : 0,
              transform: showDfInfoPanel ? "translateY(0) scale(1)" : "translateY(12px) scale(0.96)",
              visibility: showDfInfoPanel ? "visible" : "hidden",
              transition: "opacity 0.22s cubic-bezier(0.16, 1, 0.3, 1), transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), visibility 0.22s",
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
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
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
                  {activeDirectionFinderAssets.length} ACTIVE
                </span>
                <button
                  type="button"
                  onClick={() => setShowDfInfoPanel(false)}
                  title="Close DF Information Panel"
                  style={{
                    background: "rgba(0, 229, 255, 0.08)",
                    border: "1px solid rgba(0, 229, 255, 0.25)",
                    borderRadius: "4px",
                    color: "#00e5ff",
                    width: "22px",
                    height: "22px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    fontSize: "13px",
                    fontWeight: "bold",
                    lineHeight: 1,
                    padding: 0,
                    transition: "all 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "rgba(0, 229, 255, 0.2)";
                    e.currentTarget.style.borderColor = "rgba(0, 229, 255, 0.5)";
                    e.currentTarget.style.color = "#ffffff";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "rgba(0, 229, 255, 0.08)";
                    e.currentTarget.style.borderColor = "rgba(0, 229, 255, 0.25)";
                    e.currentTarget.style.color = "#00e5ff";
                  }}
                >
                  ×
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
                  {activeDirectionFinderAssets.map((asset, idx) => {
                    const name = asset.name || asset.id || `DF ${idx + 1}`;
                    const lat = typeof asset.latitude === "number" ? asset.latitude.toFixed(5) : "N/A";
                    const lon = typeof asset.longitude === "number" ? asset.longitude.toFixed(5) : "N/A";
                    return (
                      <div
                        key={asset.id || `df-asset-${idx}`}
                        style={{
                          background: "rgba(5, 13, 22, 0.6)",
                          border: "1px solid rgba(255, 255, 255, 0.08)",
                          borderRadius: "6px",
                          padding: "6px 8px",
                        }}
                      >
                        <div
                          style={{
                            fontWeight: 700,
                            color: "#ffffff",
                            fontSize: "11.5px",
                            marginBottom: "3px",
                          }}
                        >
                          {name}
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
                        style={{
                          background: "rgba(5, 13, 22, 0.6)",
                          border: "1px solid rgba(245, 158, 11, 0.25)",
                          borderRadius: "6px",
                          padding: "6px 8px",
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
                            gap: "4px",
                          }}
                        >
                          <span>Intersection</span>
                          <span style={{ color: "#94a3b8" }}>•</span>
                          <span style={{ color: "#ffffff", fontWeight: 800 }}>
                            {intItem.df1} ↔ {intItem.df2}
                          </span>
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
                          {intItem.dfDistances && intItem.dfDistances.length > 0
                            ? intItem.dfDistances.map((d, dIdx) => (
                              <Fragment key={dIdx}>
                                <span>Distance from {d.name}:</span>
                                <span style={{ color: "#d7f3ff" }}>{d.distanceKm.toFixed(1)} km</span>
                              </Fragment>
                            ))
                            : typeof intItem.distanceKm === "number" && !isNaN(intItem.distanceKm) && (
                              <>
                                <span>Distance from {intItem.df1 || "DF"}:</span>
                                <span style={{ color: "#d7f3ff" }}>{intItem.distanceKm.toFixed(1)} km</span>
                              </>
                            )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {isFullscreen && (
        <div
          style={{
            position: "absolute",
            top: 16,
            right: 60,
            zIndex: 1000,
          }}
        >
          <button
            onClick={() => setIsFullscreen(false)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: "6px 12px",
              height: 32,
              borderRadius: 8,
              background: "rgba(220, 38, 38, 0.9)", // red-600 with opacity
              backdropFilter: "blur(8px)",
              border: "1px solid rgba(248, 113, 113, 0.6)", // red-400
              color: "#fff",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
              transition: "all 0.2s ease",
              boxShadow: "0 4px 12px rgba(220, 38, 38, 0.4)",
            }}
            onMouseOver={(e) => {
              e.currentTarget.style.background = "rgba(239, 68, 68, 1)"; // red-500
              e.currentTarget.style.border = "1px solid rgba(252, 165, 165, 1)";
            }}
            onMouseOut={(e) => {
              e.currentTarget.style.background = "rgba(220, 38, 38, 0.9)";
              e.currentTarget.style.border = "1px solid rgba(248, 113, 113, 0.6)";
            }}
          >
            <X size={16} strokeWidth={2.5} />
            EXIT
          </button>
        </div>
      )}

      {!isFullscreen && (
        <div
          style={{
            position: "absolute",
            right: "clamp(10px, 1.8vw, 24px)",
            bottom: "clamp(30px, 4vh, 40px)",
            zIndex: 1000,
          }}
        >
          <button
            onClick={() => setIsFullscreen(true)}
            style={{
              width: "clamp(40px, 4.5vw, 56px)",
              height: "clamp(40px, 4.5vw, 56px)",
              borderRadius: "50%",
              background: "rgba(15, 23, 42, 0.8)",
              border: "2px solid #38bdf8",
              color: "#38bdf8",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              transition: "all 0.2s ease",
              boxShadow: "0 0 15px rgba(56, 189, 248, 0.2)",
            }}
            onMouseOver={(e) => {
              e.currentTarget.style.background = "rgba(15, 23, 42, 0.95)";
            }}
            onMouseOut={(e) => {
              e.currentTarget.style.background = "rgba(15, 23, 42, 0.8)";
            }}
          >
            <Maximize size={20} />
          </button>
        </div>
      )}

      {/* Compact Tactical Compass (BOTTOM LEFT) */}
      <div
        style={{
          position: "absolute",
          left: "15px",
          bottom: "65px",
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
        onSaveCurrentView={() => {
          if (!currentView) {
            return;
          }
          setSavedView(currentView);
        }}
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

      {/* Floating Selectors */}
      {showBaseMapSelector && (
        <div
          style={{
            position: "absolute",
            left: 92,
            top: 250,
            zIndex: 1100,
            background: "#1e293b",
            padding: "10px",
            borderRadius: "8px",
            border: "1px solid #38bdf8",
          }}
        >
          <select
            value={baseMapId}
            onChange={(e) => {
              handleBaseMapSelectionChange(e.target.value);
              setShowBaseMapSelector(false);
            }}
            style={{
              background: "#0f172a",
              color: "white",
              border: "1px solid #334155",
              padding: "4px",
            }}
          >
            {BASE_MAP_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

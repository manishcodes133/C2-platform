import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polygon,
  Popup,
  ScaleControl,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import {
  AlertTriangle,
  Circle as CircleIcon,
  Crosshair,
  Edit2,
  Eye,
  EyeOff,
  Layers,
  MapPin,
  Palette,
  Pentagon,
  Radio,
  RotateCcw,
  Save,
  Search,
  Spline,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import "leaflet/dist/leaflet.css";
import "leaflet-draw";
import "leaflet-draw/dist/leaflet.draw.css";
import { useDFContext } from "../context/DFContext";
import {
  DF_TRIANGULATION_DEVICE_IDS,
  getBearingLine,
  measurementConfidenceFromSignal,
  normalizeBearing,
  solveDfTriangulation,
  systemColor,
  type DfTriangulationEstimate,
  type Station,
} from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

type SavedMapView = {
  center: [number, number];
  zoom: number;
};

type DrawTool = "polyline" | "polygon" | "circle" | "marker" | "edit" | "delete";

type PersistedDrawShape = {
  type: "polyline" | "polygon" | "circle" | "marker";
  points?: Array<[number, number]>;
  center?: [number, number];
  radius?: number;
  color?: string;
  label?: string;
  createdAt?: string;
};

type BaseMapOption = {
  id: string;
  label: string;
  url: string;
  darkUrl?: string;
  attribution: string;
  subdomains?: string[];
  maxZoom?: number;
};

type ColorScheme = {
  range: string;
  triangulation: string;
  intersection: string;
  target: string;
  drawPolyline: string;
  drawPolygon: string;
  drawCircle: string;
};

const DF_SAVED_VIEW_KEY = "ui.df.map.savedView";
const DF_DRAW_SHAPES_KEY = "ui.df.map.drawShapes.v1";
const DF_BASE_MAP_KEY = "ui.df.map.baseMap";
const DF_COLOR_SCHEME_KEY = "ui.df.map.colorScheme.v1";
const DEFAULT_CENTER: [number, number] = [20.5937, 78.9629];
const DEFAULT_COLOR_SCHEME: ColorScheme = {
  range: "#38bdf8",
  triangulation: "#ef4444",
  intersection: "#facc15",
  target: "#ef4444",
  drawPolyline: "#2563eb",
  drawPolygon: "#f59e0b",
  drawCircle: "#22c55e",
};

const DF_BASE_MAP_OPTIONS: BaseMapOption[] = [
  {
    id: "carto-auto",
    label: "Carto Auto",
    url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    darkUrl: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
    subdomains: ["a", "b", "c", "d"],
    maxZoom: 20,
  },
  {
    id: "osm",
    label: "OpenStreetMap",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
    subdomains: ["a", "b", "c"],
    maxZoom: 19,
  },
  {
    id: "topo",
    label: "OpenTopoMap",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: "Map data: &copy; OpenStreetMap contributors, SRTM | Map style: &copy; OpenTopoMap",
    subdomains: ["a", "b", "c"],
    maxZoom: 17,
  },
];

function makeStationIcon(color: string, isSelected: boolean) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <circle cx="16" cy="16" r="14" fill="${color}22" stroke="${color}" stroke-width="${isSelected ? 2.5 : 1.5}"/>
    <circle cx="16" cy="16" r="6" fill="${color}" stroke="white" stroke-width="1.5"/>
    ${isSelected ? `<circle cx="16" cy="16" r="14" fill="none" stroke="${color}" stroke-width="1" stroke-dasharray="4 3" opacity="0.6"/>` : ""}
  </svg>`;
  return L.divIcon({ html: svg, className: "", iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -16] });
}

function makeCentroidIcon(color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">
    <circle cx="18" cy="18" r="16" fill="${color}26" stroke="${color}" stroke-width="2"/>
    <circle cx="18" cy="18" r="8" fill="${color}4d" stroke="${color}" stroke-width="1.5"/>
    <circle cx="18" cy="18" r="3" fill="${color}"/>
    <line x1="18" y1="2" x2="18" y2="10" stroke="${color}" stroke-width="1.5"/>
    <line x1="18" y1="26" x2="18" y2="34" stroke="${color}" stroke-width="1.5"/>
    <line x1="2" y1="18" x2="10" y2="18" stroke="${color}" stroke-width="1.5"/>
    <line x1="26" y1="18" x2="34" y2="18" stroke="${color}" stroke-width="1.5"/>
  </svg>`;
  return L.divIcon({ html: svg, className: "", iconSize: [36, 36], iconAnchor: [18, 18], popupAnchor: [0, -18] });
}

function parseCoordinateValue(value: string): [number, number] | null {
  const parts = value.trim().split(/[\s,]+/).filter(Boolean);
  if (parts.length !== 2) {
    return null;
  }

  const latitude = Number(parts[0]);
  const longitude = Number(parts[1]);
  if (
    Number.isNaN(latitude) ||
    Number.isNaN(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  return [latitude, longitude];
}

let animInjected = false;
function injectAnim() {
  if (animInjected || typeof document === "undefined") {
    return;
  }
  animInjected = true;
  const styleElement = document.createElement("style");
  styleElement.textContent = "@keyframes dfDash { to { stroke-dashoffset: -20; } } .df-line { animation: dfDash 1.2s linear infinite; }";
  document.head.appendChild(styleElement);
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
        map.fitBounds(L.latLngBounds(fitPoints), {
          padding: [30, 30],
          maxZoom: 16,
          animate: false,
        });
      } else {
        map.setView(center, 6, { animate: false });
      }
      map.invalidateSize();
    });
  }, [center, fitPoints, map, resetCounter, savedView]);

  return null;
}

function DFLines({
  stations,
  systemIds,
  estimate,
  showBearingLines,
  showTriangulationOverlay,
  triangulationColor,
}: {
  stations: Station[];
  systemIds: string[];
  estimate: DfTriangulationEstimate;
  showBearingLines: boolean;
  showTriangulationOverlay: boolean;
  triangulationColor: string;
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

    if (showBearingLines) {
      stations.forEach((station) => {
        if (Number.isNaN(station.bearing)) {
          return;
        }
        const color = systemColor(station.system_id, systemIds);
        const coords = getBearingLine(station.lat, station.lon, station.bearing, 150);
        const line = L.polyline(coords, {
          color,
          weight: 2.5,
          opacity: 0.9,
          dashArray: "8 5",
        });
        line.on("add", () => {
          const path = (line as any)._path as SVGPathElement | undefined;
          if (path) {
            path.classList.add("df-line");
          }
        });
        line.addTo(group);
      });
    }

    if (showTriangulationOverlay) {
      const validStations = stations.filter((station) => !Number.isNaN(station.bearing));
      if (validStations.length >= 2 && estimate.centroid) {
        validStations.forEach((station) => {
          L.polyline([[station.lat, station.lon], [estimate.centroid!.lat, estimate.centroid!.lng]], {
            color: triangulationColor,
            weight: 1.5,
            dashArray: "4 6",
            opacity: 0.45,
          }).addTo(group);
        });
      }
    }

    return () => {
      map.removeLayer(group);
    };
  }, [estimate, stations, systemIds, map, showBearingLines, showTriangulationOverlay, triangulationColor]);

  return null;
}

function DrawToolsControl({
  onReady,
  onDeactivate,
  drawColors,
}: {
  onReady: (control: any) => void;
  onDeactivate: () => void;
  drawColors: Pick<ColorScheme, "drawPolyline" | "drawPolygon" | "drawCircle">;
}) {
  const map = useMap();
  const editableLayersRef = useRef<L.FeatureGroup | null>(null);

  useEffect(() => {
    const editableLayers = new L.FeatureGroup();
    editableLayersRef.current = editableLayers;
    map.addLayer(editableLayers);

    const refreshLayerPopup = (layer: L.Layer) => {
      if (layer instanceof L.Polyline && !(layer instanceof L.Polygon)) {
        const latLngs = layer.getLatLngs() as L.LatLng[];
        const distanceMeters = latLngs.slice(1).reduce((total, point, index) => total + point.distanceTo(latLngs[index]), 0);
        layer.bindPopup(`Distance: ${(distanceMeters / 1000).toFixed(3)} km`);
        return;
      }

      if (layer instanceof L.Polygon) {
        const polygonLatLngs = (layer.getLatLngs()[0] ?? []) as L.LatLng[];
        const areaSqMeters = (L.GeometryUtil as any)?.geodesicArea?.(polygonLatLngs) ?? 0;
        layer.bindPopup(`Area: ${(areaSqMeters / 1_000_000).toFixed(3)} km^2`);
        return;
      }

      if (layer instanceof L.Circle) {
        const radiusMeters = layer.getRadius();
        const areaSqKm = ((Math.PI * radiusMeters * radiusMeters) / 1_000_000).toFixed(3);
        layer.bindPopup(`Radius: ${(radiusMeters / 1000).toFixed(3)} km | Area: ${areaSqKm} km^2`);
        return;
      }

      if (layer instanceof L.Marker) {
        const markerLayer = layer as L.Marker & { __label?: string; __createdAt?: string };
        const latLng = markerLayer.getLatLng();
        const label = markerLayer.__label ?? "Bookmark Pin";
        const createdAt = markerLayer.__createdAt ?? new Date().toLocaleString();
        markerLayer.bindTooltip(label, {
          permanent: true,
          direction: "top",
          offset: [0, -10],
          opacity: 0.95,
        });
        markerLayer.bindPopup(`<strong>${label}</strong><br/>Lat: ${latLng.lat.toFixed(6)}<br/>Lon: ${latLng.lng.toFixed(6)}<br/>Time: ${createdAt}`);
      }
    };

    const saveDrawingsToStorage = () => {
      const shapes: PersistedDrawShape[] = [];
      editableLayers.eachLayer((currentLayer: L.Layer) => {
        if (currentLayer instanceof L.Polyline && !(currentLayer instanceof L.Polygon)) {
          shapes.push({
            type: "polyline",
            color: String(currentLayer.options.color ?? "#2563eb"),
            points: (currentLayer.getLatLngs() as L.LatLng[]).map((point) => [point.lat, point.lng]),
          });
          return;
        }

        if (currentLayer instanceof L.Polygon) {
          shapes.push({
            type: "polygon",
            color: String(currentLayer.options.color ?? "#f59e0b"),
            points: ((currentLayer.getLatLngs()[0] ?? []) as L.LatLng[]).map((point) => [point.lat, point.lng]),
          });
          return;
        }

        if (currentLayer instanceof L.Circle) {
          const center = currentLayer.getLatLng();
          shapes.push({
            type: "circle",
            color: String(currentLayer.options.color ?? "#22c55e"),
            center: [center.lat, center.lng],
            radius: currentLayer.getRadius(),
          });
          return;
        }

        if (currentLayer instanceof L.Marker) {
          const markerLayer = currentLayer as L.Marker & { __label?: string; __createdAt?: string };
          const latLng = markerLayer.getLatLng();
          shapes.push({
            type: "marker",
            center: [latLng.lat, latLng.lng],
            label: markerLayer.__label ?? "Bookmark Pin",
            createdAt: markerLayer.__createdAt ?? new Date().toLocaleString(),
          });
        }
      });

      localStorage.setItem(DF_DRAW_SHAPES_KEY, JSON.stringify(shapes));
    };

    const restoreDrawingsFromStorage = () => {
      try {
        const raw = localStorage.getItem(DF_DRAW_SHAPES_KEY);
        if (!raw) {
          return;
        }
        const parsed = JSON.parse(raw) as PersistedDrawShape[];
        if (!Array.isArray(parsed)) {
          return;
        }

        parsed.forEach((shape) => {
          if (shape.type === "polyline" && shape.points && shape.points.length >= 2) {
            const layer = L.polyline(shape.points, { color: shape.color ?? "#2563eb", weight: 3 });
            editableLayers.addLayer(layer);
            refreshLayerPopup(layer);
            return;
          }

          if (shape.type === "polygon" && shape.points && shape.points.length >= 3) {
            const layer = L.polygon(shape.points, { color: shape.color ?? "#f59e0b", weight: 2 });
            editableLayers.addLayer(layer);
            refreshLayerPopup(layer);
            return;
          }

          if (shape.type === "circle" && shape.center && typeof shape.radius === "number") {
            const layer = L.circle(shape.center, { color: shape.color ?? "#22c55e", radius: shape.radius, weight: 2 });
            editableLayers.addLayer(layer);
            refreshLayerPopup(layer);
            return;
          }

          if (shape.type === "marker" && shape.center) {
            const layer = L.marker(shape.center) as L.Marker & { __label?: string; __createdAt?: string };
            layer.__label = shape.label ?? "Bookmark Pin";
            layer.__createdAt = shape.createdAt ?? new Date().toLocaleString();
            editableLayers.addLayer(layer);
            refreshLayerPopup(layer);
          }
        });
      } catch {
        // Ignore malformed local drawing state.
      }
    };

    const drawControl = new L.Control.Draw({
      position: "topright",
      draw: {
        polygon: {
          allowIntersection: true,
          showArea: true,
          shapeOptions: { color: drawColors.drawPolygon, weight: 2 },
        },
        polyline: {
          metric: true,
          shapeOptions: { color: drawColors.drawPolyline, weight: 3 },
        },
        rectangle: false,
        circle: {
          metric: true,
          showRadius: true,
          shapeOptions: { color: drawColors.drawCircle, weight: 2 },
        },
        marker: { repeatMode: false },
        circlemarker: false,
      },
      edit: {
        featureGroup: editableLayers,
        remove: true,
      },
    });

    map.addControl(drawControl);
    const nativeContainer = (drawControl as any).getContainer?.() as HTMLElement | undefined;
    if (nativeContainer) {
      nativeContainer.style.display = "none";
    }

    onReady(drawControl);
    restoreDrawingsFromStorage();

    const onDrawStop: L.LeafletEventHandlerFn = () => {
      onDeactivate();
    };
    const onEditStop: L.LeafletEventHandlerFn = () => {
      onDeactivate();
      saveDrawingsToStorage();
    };
    const onDeleteStop: L.LeafletEventHandlerFn = () => {
      onDeactivate();
      saveDrawingsToStorage();
    };

    const onCreated: L.LeafletEventHandlerFn = (event) => {
      const drawEvent = event as L.DrawEvents.Created;
      const layer = drawEvent.layer;

      if (drawEvent.layerType === "polyline") {
        (layer as L.Polyline).setStyle({ color: drawColors.drawPolyline, weight: 3 });
      } else if (drawEvent.layerType === "polygon") {
        (layer as L.Polygon).setStyle({ color: drawColors.drawPolygon, weight: 2 });
      } else if (drawEvent.layerType === "circle") {
        (layer as L.Circle).setStyle({ color: drawColors.drawCircle, weight: 2 });
      }

      editableLayers.addLayer(layer);

      if (drawEvent.layerType === "marker") {
        const markerLayer = layer as L.Marker & { __label?: string; __createdAt?: string };
        markerLayer.__createdAt = new Date().toLocaleString();
        markerLayer.__label = (window.prompt("Enter bookmark text", "Bookmark Pin") ?? "Bookmark Pin").trim() || "Bookmark Pin";
      }

      refreshLayerPopup(layer);
      if ((layer as any).openPopup) {
        (layer as any).openPopup();
      }
      saveDrawingsToStorage();
    };

    const onEdited: L.LeafletEventHandlerFn = (event) => {
      const editedLayers = (event as L.DrawEvents.Edited).layers;
      editedLayers.eachLayer((editedLayer: L.Layer) => {
        refreshLayerPopup(editedLayer);
      });
      saveDrawingsToStorage();
    };

    const onDeleted: L.LeafletEventHandlerFn = () => {
      saveDrawingsToStorage();
    };

    map.on(L.Draw.Event.DRAWSTOP, onDrawStop);
    map.on(L.Draw.Event.EDITSTOP, onEditStop);
    map.on(L.Draw.Event.DELETESTOP, onDeleteStop);
    map.on(L.Draw.Event.CREATED, onCreated);
    map.on(L.Draw.Event.EDITED, onEdited);
    map.on(L.Draw.Event.DELETED, onDeleted);

    return () => {
      map.off(L.Draw.Event.DRAWSTOP, onDrawStop);
      map.off(L.Draw.Event.EDITSTOP, onEditStop);
      map.off(L.Draw.Event.DELETESTOP, onDeleteStop);
      map.off(L.Draw.Event.CREATED, onCreated);
      map.off(L.Draw.Event.EDITED, onEdited);
      map.off(L.Draw.Event.DELETED, onDeleted);
      saveDrawingsToStorage();
      onReady(null);
      map.removeControl(drawControl);
      map.removeLayer(editableLayers);
      editableLayersRef.current = null;
    };
  }, [drawColors.drawCircle, drawColors.drawPolygon, drawColors.drawPolyline, map, onDeactivate, onReady]);

  useEffect(() => {
    const editableLayers = editableLayersRef.current;
    if (!editableLayers) {
      return;
    }

    editableLayers.eachLayer((layer: L.Layer) => {
      if (layer instanceof L.Polyline && !(layer instanceof L.Polygon)) {
        layer.setStyle({ color: drawColors.drawPolyline, weight: 3 });
        return;
      }

      if (layer instanceof L.Polygon) {
        layer.setStyle({ color: drawColors.drawPolygon, weight: 2 });
        return;
      }

      if (layer instanceof L.Circle) {
        layer.setStyle({ color: drawColors.drawCircle, weight: 2 });
      }
    });
  }, [drawColors.drawCircle, drawColors.drawPolygon, drawColors.drawPolyline]);

  return null;
}

export default function MapView() {
  const { latestBySystem, systemIds, selectedSystems } = useDFContext();
  const { theme, mode } = useTheme();
  const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;
  const triangulationIds = useMemo(
    () => DF_TRIANGULATION_DEVICE_IDS.filter((systemId) => activeIds.includes(systemId)),
    [activeIds],
  );
  const accentColor = theme.colors.primary;
  const toolbarBackground = mode === "dark" ? "rgba(15, 23, 42, 0.78)" : "rgba(255, 255, 255, 0.82)";
  const toolbarBorder = mode === "dark" ? "rgba(56, 189, 248, 0.3)" : "rgba(37, 99, 235, 0.24)";
  const buttonBackground = mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(15,23,42,0.04)";
  const buttonBorder = mode === "dark" ? "rgba(255,255,255,0.1)" : "rgba(15,23,42,0.12)";
  const overlayCard = mode === "dark" ? "rgba(6,13,26,0.92)" : "rgba(255,255,255,0.94)";

  const [showStationRanges, setShowStationRanges] = useState(true);
  const [showBearingLines, setShowBearingLines] = useState(true);
  const [showTriangulationOverlay, setShowTriangulationOverlay] = useState(true);
  const [showLegend, setShowLegend] = useState(true);
  const [showBaseMapSelector, setShowBaseMapSelector] = useState(false);
  const [showColorControls, setShowColorControls] = useState(false);
  const [showCoordinateJump, setShowCoordinateJump] = useState(false);
  const [currentView, setCurrentView] = useState<SavedMapView | null>(null);
  const [savedView, setSavedView] = useState<SavedMapView | null>(() => {
    try {
      const raw = localStorage.getItem(DF_SAVED_VIEW_KEY);
      if (!raw) {
        return null;
      }
      const parsed = JSON.parse(raw) as SavedMapView;
      if (
        Array.isArray(parsed.center) &&
        parsed.center.length === 2 &&
        typeof parsed.center[0] === "number" &&
        typeof parsed.center[1] === "number" &&
        typeof parsed.zoom === "number"
      ) {
        return parsed;
      }
    } catch {
      // Ignore malformed saved view data.
    }
    return null;
  });
  const [baseMapId, setBaseMapId] = useState<string>(() => localStorage.getItem(DF_BASE_MAP_KEY) ?? "carto-auto");
  const [colorScheme, setColorScheme] = useState<ColorScheme>(() => {
    try {
      const raw = localStorage.getItem(DF_COLOR_SCHEME_KEY);
      if (!raw) {
        return DEFAULT_COLOR_SCHEME;
      }
      const parsed = JSON.parse(raw) as Partial<ColorScheme>;
      return { ...DEFAULT_COLOR_SCHEME, ...parsed };
    } catch {
      return DEFAULT_COLOR_SCHEME;
    }
  });
  const [resetCounter, setResetCounter] = useState(0);
  const [activeTool, setActiveTool] = useState<DrawTool | null>(null);
  const [mousePosition, setMousePosition] = useState<[number, number] | null>(null);
  const [coordinateValue, setCoordinateValue] = useState("");
  const [coordinateError, setCoordinateError] = useState<string | null>(null);
  const [jumpTarget, setJumpTarget] = useState<[number, number] | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const drawControlRef = useRef<any>(null);

  useEffect(() => {
    if (savedView) {
      localStorage.setItem(DF_SAVED_VIEW_KEY, JSON.stringify(savedView));
      return;
    }
    localStorage.removeItem(DF_SAVED_VIEW_KEY);
  }, [savedView]);

  useEffect(() => {
    localStorage.setItem(DF_BASE_MAP_KEY, baseMapId);
  }, [baseMapId]);

  useEffect(() => {
    localStorage.setItem(DF_COLOR_SCHEME_KEY, JSON.stringify(colorScheme));
  }, [colorScheme]);

  const handleDrawControlReady = useCallback((control: any) => {
    drawControlRef.current = control;
  }, []);

  const handleColorChange = useCallback((key: keyof ColorScheme, value: string) => {
    setColorScheme((current) => ({ ...current, [key]: value }));
  }, []);

  const handleDrawTool = useCallback((tool: DrawTool) => {
    const control = drawControlRef.current;
    if (!control) {
      return;
    }

    const drawModes = control._toolbars?.draw?._modes;
    const editModes = control._toolbars?.edit?._modes;

    if (activeTool) {
      if (activeTool === "edit") {
        editModes?.edit?.handler?.disable?.();
      } else if (activeTool === "delete") {
        editModes?.remove?.handler?.disable?.();
      } else {
        drawModes?.[activeTool]?.handler?.disable?.();
      }
    }

    if (activeTool === tool) {
      setActiveTool(null);
      return;
    }

    if (tool === "edit") {
      editModes?.edit?.handler?.enable?.();
    } else if (tool === "delete") {
      editModes?.remove?.handler?.enable?.();
    } else {
      drawModes?.[tool]?.handler?.enable?.();
    }

    setActiveTool(tool);
  }, [activeTool]);

  const handleCoordinateJump = useCallback(() => {
    const parsed = parseCoordinateValue(coordinateValue);
    if (!parsed) {
      setCoordinateError("Use decimal latitude and longitude, for example 28.6139, 77.2090.");
      return;
    }

    setCoordinateError(null);
    setJumpTarget(parsed);
    mapRef.current?.setView(parsed, Math.max(mapRef.current?.getZoom() ?? 6, 12), { animate: true });
    setShowCoordinateJump(false);
  }, [coordinateValue]);

  const selectedBaseMap = useMemo(
    () => DF_BASE_MAP_OPTIONS.find((option) => option.id === baseMapId) ?? DF_BASE_MAP_OPTIONS[0],
    [baseMapId],
  );

  const tileUrl = selectedBaseMap.id === "carto-auto" && selectedBaseMap.darkUrl
    ? (mode === "dark" ? selectedBaseMap.darkUrl : selectedBaseMap.url)
    : selectedBaseMap.url;

  const stations: Station[] = triangulationIds
    .map((systemId) => {
      const record = latestBySystem[systemId];
      if (!record) {
        return null;
      }
      const latitude = Number(record.lat);
      const longitude = Number(record.lon);
      if (Number.isNaN(latitude) || Number.isNaN(longitude) || (latitude === 0 && longitude === 0)) {
        return null;
      }
      return { system_id: systemId, lat: latitude, lon: longitude, bearing: normalizeBearing(record.doa) };
    })
    .filter(Boolean) as Station[];

  const triangulationMeasurements = stations
    .map((station) => {
      const record = latestBySystem[station.system_id];
      if (!record || Number.isNaN(station.bearing)) {
        return null;
      }

      return {
        systemId: station.system_id,
        lat: station.lat,
        lon: station.lon,
        bearing: station.bearing,
        power: record.power,
        snr: record.snr,
        confidence: measurementConfidenceFromSignal(record.power, record.snr),
      };
    })
    .filter(Boolean);

  const triangulationEstimate = useMemo(
    () => solveDfTriangulation(triangulationMeasurements, {
      heatmapGridSize: 13,
      heatmapCellSizeM: 220,
      maxIntersectionDistanceM: 120_000,
    }),
    [triangulationMeasurements],
  );

  const { intersections, centroid, ellipse, heatmap, warning } = triangulationEstimate;
  const maxHeatDensity = useMemo(
    () => Math.max(1, ...heatmap.map((cell) => cell.density)),
    [heatmap],
  );

  const center: [number, number] = stations.length > 0
    ? [
        stations.reduce((sum, station) => sum + station.lat, 0) / stations.length,
        stations.reduce((sum, station) => sum + station.lon, 0) / stations.length,
      ]
    : DEFAULT_CENTER;

  const fitPoints = useMemo<Array<[number, number]>>(() => {
    const points = stations.map((station) => [station.lat, station.lon] as [number, number]);
    if (showTriangulationOverlay) {
      intersections.forEach((point) => {
        points.push([point.lat, point.lng]);
      });
      if (centroid) {
        points.push([centroid.lat, centroid.lng]);
      }
      if (ellipse) {
        ellipse.polygon.forEach((point) => {
          points.push([point.lat, point.lng]);
        });
      }
    }
    return points;
  }, [stations, intersections, centroid, ellipse, showTriangulationOverlay]);

  const initialCenter = savedView?.center ?? center;
  const initialZoom = savedView?.zoom ?? 6;

  return (
    <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, overflow: "hidden", height: "100%", display: "flex", flexDirection: "column", boxShadow: theme.shadows.sm }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${theme.colors.border}`, background: mode === "dark" ? "rgba(0,229,255,0.04)" : "rgba(37,99,235,0.08)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: accentColor, boxShadow: `0 0 6px ${accentColor}` }} />
        <span style={{ fontSize: 11, fontWeight: 600, color: theme.colors.textPrimary, letterSpacing: "0.8px", fontFamily: theme.typography.fontFamily }}>
          TACTICAL MAP · DF 5507 / 5508 / 5509
        </span>
        <span style={{ marginLeft: "auto", fontSize: 10, fontFamily: theme.typography.fontFamily, color: theme.colors.textSecondary }}>
          {stations.length} DF DEVICE{stations.length !== 1 ? "S" : ""}{showTriangulationOverlay && triangulationMeasurements.length >= 2 && centroid ? " · TRIANGULATED" : ""}
        </span>
      </div>

      <div style={{ flex: 1, position: "relative" }}>
        <MapContainer center={initialCenter} zoom={initialZoom} zoomControl={false} style={{ width: "100%", height: "100%" }}>
          <MousePositionTracker onPositionChange={setMousePosition} />
          <MapViewportTracker onViewChange={setCurrentView} />
          <MapResetController center={center} fitPoints={fitPoints} savedView={savedView} resetCounter={resetCounter} />
          <MapResizeController />
          <MapRefCapture mapRef={mapRef} />
          <AttributionPrefixController />
          <DrawToolsControl
            onReady={handleDrawControlReady}
            onDeactivate={() => setActiveTool(null)}
            drawColors={{
              drawPolyline: colorScheme.drawPolyline,
              drawPolygon: colorScheme.drawPolygon,
              drawCircle: colorScheme.drawCircle,
            }}
          />
          <ScaleControl position="bottomleft" />

          <TileLayer
            key={`${selectedBaseMap.id}-${mode}`}
            url={tileUrl}
            attribution={selectedBaseMap.attribution}
            subdomains={selectedBaseMap.subdomains}
            maxZoom={selectedBaseMap.maxZoom}
          />

          <DFLines
            stations={stations}
            systemIds={systemIds}
            estimate={triangulationEstimate}
            showBearingLines={showBearingLines}
            showTriangulationOverlay={showTriangulationOverlay}
            triangulationColor={colorScheme.triangulation}
          />

          {showTriangulationOverlay && heatmap.map((cell) => {
            const densityRatio = cell.density / maxHeatDensity;
            const opacity = 0.06 + densityRatio * 0.28;
            const hue = Math.round(220 - densityRatio * 180);
            return (
              <Circle
                key={`heat-${cell.lat}-${cell.lng}`}
                center={[cell.lat, cell.lng]}
                radius={220}
                pathOptions={{
                  color: "transparent",
                  fillColor: `hsl(${hue}, 92%, 56%)`,
                  fillOpacity: opacity,
                  weight: 0,
                }}
              />
            );
          })}

          {showTriangulationOverlay && ellipse && (
            <Polygon
              positions={ellipse.polygon.map((point) => [point.lat, point.lng])}
              pathOptions={{
                color: colorScheme.triangulation,
                fillColor: colorScheme.triangulation,
                fillOpacity: 0.08,
                weight: 2,
                dashArray: "6 4",
              }}
            />
          )}

          {stations.map((station) => {
            const color = systemColor(station.system_id, systemIds);
            const isSelected = selectedSystems.length === 0 || selectedSystems.includes(station.system_id);
            const record = latestBySystem[station.system_id];

            return (
              <React.Fragment key={station.system_id}>
                {showStationRanges && (
                  <Circle
                    center={[station.lat, station.lon]}
                    radius={50000}
                    pathOptions={{ color: colorScheme.range, weight: 1, fillOpacity: 0.04, opacity: 0.35 }}
                  />
                )}
                <Marker position={[station.lat, station.lon]} icon={makeStationIcon(color, isSelected)}>
                  <Popup>
                    <div style={{ fontSize: 12, lineHeight: 1.8, minWidth: 150, background: theme.colors.surface, color: theme.colors.textPrimary, padding: 8, borderRadius: 6, border: `1px solid ${theme.colors.border}` }}>
                      <b style={{ color }}>{station.system_id}</b>
                      <br />
                      {record && (
                        <>
                          Freq: <b>{record.freq.toFixed(1)} MHz</b>
                          <br />
                          Power: <b>{record.power.toFixed(0)} dBm</b>
                          <br />
                          DOA: <b>{Number.isNaN(record.doa) ? "—" : `${record.doa.toFixed(0)}°`}</b>
                        </>
                      )}
                    </div>
                  </Popup>
                </Marker>
              </React.Fragment>
            );
          })}

          {showTriangulationOverlay && centroid && (
            <Marker position={[centroid.lat, centroid.lng]} icon={makeCentroidIcon(colorScheme.target)}>
              <Popup>
                <div style={{ fontSize: 12, background: theme.colors.surface, color: theme.colors.textPrimary, padding: 8, borderRadius: 6, border: `1px solid ${theme.colors.border}` }}>
                  <b style={{ color: colorScheme.target }}>TRIANGULATED TARGET</b>
                  <br />
                  Devices: {triangulationMeasurements.length}
                  <br />
                  Intersections: {intersections.length}
                  <br />
                  Confidence: {ellipse ? `${Math.round(ellipse.confidenceLevel * 100)}%` : "Pending"}
                  <br />
                  Lat: {centroid.lat.toFixed(5)}
                  <br />
                  Lon: {centroid.lng.toFixed(5)}
                  {ellipse && (
                    <>
                      <br />
                      Major/Minor: {(ellipse.semiMajorAxisM / 1000).toFixed(2)} km / {(ellipse.semiMinorAxisM / 1000).toFixed(2)} km
                    </>
                  )}
                </div>
              </Popup>
            </Marker>
          )}

          {jumpTarget && (
            <CircleMarker
              center={jumpTarget}
              radius={7}
              pathOptions={{ color: accentColor, fillColor: accentColor, fillOpacity: 0.55, weight: 2 }}
            >
              <Popup>
                <div style={{ fontSize: 12, background: theme.colors.surface, color: theme.colors.textPrimary, padding: 8, borderRadius: 6, border: `1px solid ${theme.colors.border}` }}>
                  <b>JUMP TARGET</b>
                  <br />
                  Lat: {jumpTarget[0].toFixed(6)}
                  <br />
                  Lon: {jumpTarget[1].toFixed(6)}
                </div>
              </Popup>
            </CircleMarker>
          )}

          {showTriangulationOverlay && intersections.map((point, index) => (
            <CircleMarker
              key={`intersection-${index}`}
              center={[point.lat, point.lng]}
              radius={4 + point.weight * 2}
              pathOptions={{ color: colorScheme.intersection, fillColor: colorScheme.intersection, fillOpacity: 0.8, weight: 2 }}
            />
          ))}
        </MapContainer>

        <div
          style={{
            position: "absolute",
            left: 16,
            top: 16,
            zIndex: 1000,
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            padding: "8px 12px",
            borderRadius: 16,
            background: toolbarBackground,
            backdropFilter: "blur(12px)",
            border: `1px solid ${toolbarBorder}`,
            boxShadow: "0 10px 25px rgba(0,0,0,0.22)",
          }}
        >
          {[
            {
              icon: Save,
              title: "Save View",
              onClick: () => currentView && setSavedView(currentView),
              active: Boolean(savedView),
            },
            {
              icon: RotateCcw,
              title: "Reset View",
              onClick: () => setResetCounter((current) => current + 1),
              active: false,
            },
            {
              icon: Crosshair,
              title: showStationRanges ? "Hide Ranges" : "Show Ranges",
              onClick: () => setShowStationRanges((current) => !current),
              active: showStationRanges,
            },
            {
              icon: Radio,
              title: showBearingLines ? "Hide Bearings" : "Show Bearings",
              onClick: () => setShowBearingLines((current) => !current),
              active: showBearingLines,
            },
            {
              icon: AlertTriangle,
              title: showTriangulationOverlay ? "Hide Triangulation" : "Show Triangulation",
              onClick: () => setShowTriangulationOverlay((current) => !current),
              active: showTriangulationOverlay,
              color: "#fb7185",
            },
            {
              icon: showLegend ? EyeOff : Eye,
              title: showLegend ? "Hide Legend" : "Show Legend",
              onClick: () => setShowLegend((current) => !current),
              active: showLegend,
            },
            {
              icon: Layers,
              title: "Map Layers",
              onClick: () => {
                setShowBaseMapSelector((current) => !current);
                setShowColorControls(false);
                setShowCoordinateJump(false);
              },
              active: showBaseMapSelector,
            },
            {
              icon: Palette,
              title: "Overlay Colors",
              onClick: () => {
                setShowColorControls((current) => !current);
                setShowBaseMapSelector(false);
                setShowCoordinateJump(false);
              },
              active: showColorControls,
            },
            {
              icon: Search,
              title: "Go To Coordinates",
              onClick: () => {
                setShowCoordinateJump((current) => !current);
                setShowBaseMapSelector(false);
                setShowColorControls(false);
              },
              active: showCoordinateJump,
            },
          ].map((button, index) => (
            <button
              key={`toggle-${index}`}
              type="button"
              title={button.title}
              onClick={button.onClick}
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: button.active ? `${accentColor}22` : buttonBackground,
                border: `1px solid ${button.active ? accentColor : buttonBorder}`,
                color: button.color ?? (button.active ? accentColor : theme.colors.textPrimary),
                transition: "all 0.2s",
              }}
            >
              <button.icon size={16} strokeWidth={2.2} />
            </button>
          ))}

          <div style={{ width: 1, height: 28, background: buttonBorder, margin: "0 2px", alignSelf: "center" }} />

          {[
            { icon: ZoomIn, title: "Zoom In", onClick: () => mapRef.current?.zoomIn() },
            { icon: ZoomOut, title: "Zoom Out", onClick: () => mapRef.current?.zoomOut() },
          ].map((button, index) => (
            <button
              key={`zoom-${index}`}
              type="button"
              title={button.title}
              onClick={button.onClick}
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: buttonBackground,
                border: `1px solid ${buttonBorder}`,
                color: theme.colors.textPrimary,
                transition: "all 0.2s",
              }}
            >
              <button.icon size={16} strokeWidth={2.2} />
            </button>
          ))}

          <div style={{ width: 1, height: 28, background: buttonBorder, margin: "0 2px", alignSelf: "center" }} />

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
              onClick={() => handleDrawTool(tool as DrawTool)}
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: activeTool === tool ? `${accentColor}22` : buttonBackground,
                border: `1px solid ${activeTool === tool ? accentColor : buttonBorder}`,
                color: activeTool === tool ? accentColor : theme.colors.textPrimary,
                transition: "all 0.2s",
              }}
            >
              <Icon size={16} strokeWidth={2.2} />
            </button>
          ))}
        </div>

        {mousePosition && (
          <div
            style={{
              position: "absolute",
              left: 16,
              bottom: 16,
              zIndex: 1000,
              background: overlayCard,
              backdropFilter: "blur(8px)",
              border: `1px solid ${theme.colors.border}`,
              padding: "6px 12px",
              borderRadius: 8,
              color: accentColor,
              fontSize: 11,
              fontFamily: "monospace",
              letterSpacing: "0.5px",
            }}
          >
            LAT: {mousePosition[0].toFixed(6)} | LON: {mousePosition[1].toFixed(6)}
          </div>
        )}

        {showLegend && (
          <div style={{ position: "absolute", right: 12, bottom: 12, zIndex: 1000, background: overlayCard, border: `1px solid ${theme.colors.border}`, borderRadius: 8, padding: "8px 12px", fontSize: 10, fontFamily: theme.typography.fontFamily, display: "flex", flexDirection: "column", gap: 5 }}>
            {triangulationIds.map((systemId) => (
              <div key={systemId} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: systemColor(systemId, systemIds) }} />
                <span style={{ color: theme.colors.textSecondary }}>{systemId}</span>
              </div>
            ))}
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: colorScheme.range }} />
              <span style={{ color: theme.colors.textSecondary }}>Station ranges</span>
            </div>
            {showTriangulationOverlay && intersections.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: colorScheme.intersection }} />
                <span style={{ color: theme.colors.textSecondary }}>Intersections ({intersections.length})</span>
              </div>
            )}
            {showTriangulationOverlay && centroid && (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: colorScheme.target }} />
                <span style={{ color: theme.colors.textSecondary }}>Target</span>
              </div>
            )}
            {showTriangulationOverlay && ellipse && (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: colorScheme.triangulation }} />
                <span style={{ color: theme.colors.textSecondary }}>Uncertainty ellipse</span>
              </div>
            )}
            {showTriangulationOverlay && heatmap.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: "hsl(24,92%,56%)" }} />
                <span style={{ color: theme.colors.textSecondary }}>Heatmap ({heatmap.length})</span>
              </div>
            )}
          </div>
        )}

        {showTriangulationOverlay && warning && (
          <div
            style={{
              position: "absolute",
              right: 12,
              top: 68,
              zIndex: 1000,
              maxWidth: 320,
              background: overlayCard,
              border: `1px solid ${theme.colors.border}`,
              borderRadius: 8,
              padding: "10px 12px",
              color: theme.colors.textSecondary,
              fontSize: 11,
              lineHeight: 1.5,
              boxShadow: theme.shadows.md,
            }}
          >
            <div style={{ color: theme.colors.textPrimary, fontWeight: 700, marginBottom: 4 }}>Triangulation Status</div>
            <div>{warning}</div>
          </div>
        )}

        {showBaseMapSelector && (
          <div
            style={{
              position: "absolute",
              left: 92,
              top: 68,
              zIndex: 1100,
              background: overlayCard,
              padding: 10,
              borderRadius: 8,
              border: `1px solid ${theme.colors.border}`,
              boxShadow: theme.shadows.md,
            }}
          >
            <select
              value={baseMapId}
              onChange={(event) => {
                setBaseMapId(event.target.value);
                setShowBaseMapSelector(false);
              }}
              style={{
                minWidth: 180,
                background: theme.colors.surface,
                color: theme.colors.textPrimary,
                border: `1px solid ${theme.colors.border}`,
                padding: 6,
                borderRadius: 6,
                fontFamily: theme.typography.fontFamily,
              }}
            >
              {DF_BASE_MAP_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {showColorControls && (
          <div
            style={{
              position: "absolute",
              left: 136,
              top: 68,
              zIndex: 1100,
              width: 250,
              background: overlayCard,
              padding: 12,
              borderRadius: 10,
              border: `1px solid ${theme.colors.border}`,
              boxShadow: theme.shadows.md,
              display: "grid",
              gap: 10,
            }}
          >
            {[
              ["range", "Station Rings"],
              ["triangulation", "Triangulation"],
              ["intersection", "Intersections"],
              ["target", "Target"],
              ["drawPolyline", "Draw Line"],
              ["drawPolygon", "Draw Polygon"],
              ["drawCircle", "Draw Circle"],
            ].map(([key, label]) => (
              <label key={key} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, color: theme.colors.textSecondary, fontSize: 11, fontFamily: theme.typography.fontFamily }}>
                <span>{label}</span>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input
                    type="color"
                    value={colorScheme[key as keyof ColorScheme]}
                    onChange={(event) => handleColorChange(key as keyof ColorScheme, event.target.value)}
                    style={{ width: 34, height: 28, padding: 0, border: `1px solid ${theme.colors.border}`, borderRadius: 6, background: theme.colors.surface, cursor: "pointer" }}
                  />
                  <span style={{ minWidth: 68, textAlign: "right", color: theme.colors.textPrimary }}>{colorScheme[key as keyof ColorScheme].toUpperCase()}</span>
                </div>
              </label>
            ))}
          </div>
        )}

        {showCoordinateJump && (
          <div
            style={{
              position: "absolute",
              left: 180,
              top: 68,
              zIndex: 1100,
              width: 280,
              background: overlayCard,
              padding: 12,
              borderRadius: 10,
              border: `1px solid ${theme.colors.border}`,
              boxShadow: theme.shadows.md,
              display: "grid",
              gap: 10,
            }}
          >
            <div style={{ fontSize: 11, color: theme.colors.textSecondary, fontFamily: theme.typography.fontFamily }}>
              Enter decimal latitude and longitude.
            </div>
            <input
              type="text"
              value={coordinateValue}
              placeholder="28.6139, 77.2090"
              onChange={(event) => {
                setCoordinateValue(event.target.value);
                if (coordinateError) {
                  setCoordinateError(null);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  handleCoordinateJump();
                }
              }}
              style={{
                width: "100%",
                background: theme.colors.surface,
                color: theme.colors.textPrimary,
                border: `1px solid ${theme.colors.border}`,
                padding: "8px 10px",
                borderRadius: 6,
                fontFamily: theme.typography.fontFamily,
              }}
            />
            {coordinateError && (
              <div style={{ fontSize: 11, color: "#f97316", fontFamily: theme.typography.fontFamily }}>
                {coordinateError}
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setCoordinateValue("");
                  setCoordinateError(null);
                  setJumpTarget(null);
                }}
                style={{
                  flex: 1,
                  padding: "8px 10px",
                  borderRadius: 6,
                  border: `1px solid ${theme.colors.border}`,
                  background: buttonBackground,
                  color: theme.colors.textPrimary,
                  cursor: "pointer",
                }}
              >
                Clear Marker
              </button>
              <button
                type="button"
                onClick={handleCoordinateJump}
                style={{
                  flex: 1,
                  padding: "8px 10px",
                  borderRadius: 6,
                  border: `1px solid ${accentColor}`,
                  background: `${accentColor}22`,
                  color: accentColor,
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                Jump
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

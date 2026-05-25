import { useCallback, useEffect, useRef, useState } from "react";
import L from "leaflet";
import { MapContainer, TileLayer, Polygon, Popup, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet-draw";
import "leaflet-draw/dist/leaflet.draw.css";
import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
import { useTheme } from "../../context/ThemeContext";
import {
  getGeofences,
  createGeofence,
  deleteGeofence,
  type GeofenceRecord,
  type CreateGeofenceRequest,
} from "../../api/geofences";

// ─── Map Style Config ─────────────────────────────────────────────────────────

/**
 * Supported map tile providers.
 * To add a new provider, extend this object and update MapStyleKey accordingly.
 */
const MAP_STYLES = {
  dark: {
    name: "Dark",
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution: "&copy; <a href='https://carto.com/'>CARTO</a> &copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a> contributors",
    maxZoom: 20,
  },
  osm: {
    name: "OpenStreetMap",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a> contributors",
    maxZoom: 19,
  },
  satellite: {
    name: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "&copy; <a href='https://www.esri.com/'>Esri</a>, Maxar, Earthstar Geographics",
    maxZoom: 19,
  },
  terrain: {
    name: "Terrain",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution: "&copy; <a href='https://opentopomap.org/'>OpenTopoMap</a> &copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a> contributors",
    maxZoom: 17,
  },
} as const;

/** Union of valid map style keys */
type MapStyleKey = keyof typeof MAP_STYLES;

// ─── Map Style Icons (SVG inline strings) ────────────────────────────────────

const STYLE_ICONS: Record<MapStyleKey, string> = {
  dark: "🌑",
  osm: "🗺️",
  satellite: "🛰️",
  terrain: "⛰️",
};

// ─── Map Style Selector Component ────────────────────────────────────────────

/**
 * Floating map style selector that sits above the map in the top-right.
 * Rendered outside of Leaflet's DOM tree to avoid z-index conflicts.
 */
function MapStyleSelector({
  current,
  onChange,
}: {
  current: MapStyleKey;
  onChange: (style: MapStyleKey) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div
      ref={ref}
      style={{
        position: "absolute",
        top: 10,
        left: 10, // left side to avoid conflicting with Leaflet draw controls (top-right)
        zIndex: 1000,
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
      }}
    >
      {/* Trigger button */}
      <button
        onClick={() => setOpen((v) => !v)}
        title="Switch map layer"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "6px 10px",
          background: "rgba(10, 14, 20, 0.85)",
          border: "1px solid rgba(0, 229, 255, 0.25)",
          borderRadius: 8,
          color: "#e2e8f0",
          fontSize: 12,
          fontWeight: 600,
          cursor: "pointer",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          letterSpacing: "0.04em",
          boxShadow: "0 2px 12px rgba(0,0,0,0.5)",
          transition: "border-color 0.2s, box-shadow 0.2s",
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(0, 229, 255, 0.6)";
          (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 0 12px rgba(0,229,255,0.2)";
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(0, 229, 255, 0.25)";
          (e.currentTarget as HTMLButtonElement).style.boxShadow = "0 2px 12px rgba(0,0,0,0.5)";
        }}
      >
        <span>{STYLE_ICONS[current]}</span>
        <span>{MAP_STYLES[current].name}</span>
        <span style={{ opacity: 0.5, fontSize: 10 }}>{open ? "▲" : "▼"}</span>
      </button>

      {/* Dropdown */}
      {open && (
        <div
          style={{
            marginTop: 4,
            background: "rgba(10, 14, 20, 0.92)",
            border: "1px solid rgba(0, 229, 255, 0.2)",
            borderRadius: 8,
            overflow: "hidden",
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            boxShadow: "0 8px 32px rgba(0,0,0,0.6)",
            minWidth: 150,
          }}
        >
          {(Object.keys(MAP_STYLES) as MapStyleKey[]).map((key) => {
            const isActive = key === current;
            return (
              <button
                key={key}
                onClick={() => {
                  onChange(key);
                  setOpen(false);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  width: "100%",
                  padding: "8px 12px",
                  background: isActive ? "rgba(0, 229, 255, 0.1)" : "transparent",
                  border: "none",
                  borderLeft: isActive ? "2px solid #00E5FF" : "2px solid transparent",
                  color: isActive ? "#00E5FF" : "#cbd5e1",
                  fontSize: 12,
                  fontWeight: isActive ? 700 : 400,
                  cursor: "pointer",
                  textAlign: "left",
                  letterSpacing: "0.03em",
                  transition: "background 0.15s, color 0.15s",
                }}
                onMouseEnter={(e) => {
                  if (!isActive) {
                    (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.05)";
                    (e.currentTarget as HTMLButtonElement).style.color = "#e2e8f0";
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isActive) {
                    (e.currentTarget as HTMLButtonElement).style.background = "transparent";
                    (e.currentTarget as HTMLButtonElement).style.color = "#cbd5e1";
                  }
                }}
              >
                <span style={{ fontSize: 14 }}>{STYLE_ICONS[key]}</span>
                <span>{MAP_STYLES[key].name}</span>
                {isActive && (
                  <span style={{ marginLeft: "auto", fontSize: 10, opacity: 0.7 }}>✓</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Dynamic Tile Layer Component ────────────────────────────────────────────

/**
 * Swaps the active TileLayer when the user changes map styles.
 * Uses Leaflet's native setUrl/setOpacity for a smooth crossfade effect.
 */
function DynamicTileLayer({ styleKey }: { styleKey: MapStyleKey }) {
  const style = MAP_STYLES[styleKey];
  // Key change forces React to unmount + remount the TileLayer,
  // giving a clean tile swap. The CSS transition on .leaflet-tile handles
  // the fade effect.
  return (
    <TileLayer
      key={styleKey}
      url={style.url}
      attribution={style.attribution}
      maxZoom={style.maxZoom}
      // Inline CSS fade-in for tile swap smoothness
      className="map-tile-layer"
    />
  );
}

// ─── Draw Control Component ───────────────────────────────────────────────────

function DrawControl({
  onPolygonCreated,
  onVertexAdded,
}: {
  onPolygonCreated: (latlngs: L.LatLng[]) => void;
  onVertexAdded?: (count: number) => void;
}) {
  const map = useMap();

  useEffect(() => {
    const drawnItems = new L.FeatureGroup();
    map.addLayer(drawnItems);

    const drawControl = new L.Control.Draw({
      position: "topright",
      draw: {
        polygon: {
          allowIntersection: true,
          showArea: true,
          shapeOptions: {
            color: "#f97316",
            weight: 2,
            fillColor: "#f97316",
            fillOpacity: 0.1,
          },
        },
        polyline: false,
        rectangle: false,
        circle: false,
        marker: false,
        circlemarker: false,
      },
      edit: {
        featureGroup: drawnItems,
        remove: true,
      },
    });
    map.addControl(drawControl);

    // Track vertex count during drawing for UI feedback
    const onDrawVertex = () => {
      const drawToolbar = (drawControl as any)._toolbars?.draw;
      const polygonHandler = drawToolbar?._modes?.polygon?.handler;
      const markerCount = polygonHandler?._markers?.length ?? 0;
      onVertexAdded?.(markerCount);
    };

    // Polygon completed — user double-clicked or clicked first vertex
    const onCreated = (e: any) => {
      const layer = e.layer as L.Polygon;
      const latlngs = layer.getLatLngs()[0] as L.LatLng[];

      if (latlngs.length >= 3) {
        onPolygonCreated(latlngs);
      }

      // Don't keep in drawnItems — we render from React state
      setTimeout(() => {
        try { drawnItems.removeLayer(layer); } catch {}
      }, 100);
    };

    // Allow Enter key to finish polygon (standard GIS behavior)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      const drawToolbar = (drawControl as any)._toolbars?.draw;
      const polygonHandler = drawToolbar?._modes?.polygon?.handler;
      if (polygonHandler?.enabled?.() && (polygonHandler._markers?.length ?? 0) >= 3) {
        polygonHandler.completeShape();
      }
    };

    map.on(L.Draw.Event.CREATED, onCreated);
    map.on("draw:drawvertex", onDrawVertex);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      map.off(L.Draw.Event.CREATED, onCreated);
      map.off("draw:drawvertex", onDrawVertex);
      map.removeControl(drawControl);
      map.removeLayer(drawnItems);
    };
  }, [map, onPolygonCreated, onVertexAdded]);

  return null;
}

// ─── Severity colors ──────────────────────────────────────────────────────────

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: "#ef4444",
  HIGH: "#f97316",
  MEDIUM: "#eab308",
  LOW: "#22c55e",
};

function getSeverityColor(severity: string): string {
  return SEVERITY_COLORS[severity?.toUpperCase()] ?? "#f97316";
}

// ─── Tile fade-in CSS ─────────────────────────────────────────────────────────

/**
 * Injected once into the document head to enable smooth tile crossfade.
 * Leaflet tiles load asynchronously; this CSS ensures they fade in rather
 * than popping in abruptly.
 */
const TILE_FADE_CSS = `
  .leaflet-tile {
    transition: opacity 0.3s ease !important;
  }
`;

function InjectTileFadeStyles() {
  useEffect(() => {
    const id = "geofence-tile-fade";
    if (document.getElementById(id)) return;
    const style = document.createElement("style");
    style.id = id;
    style.textContent = TILE_FADE_CSS;
    document.head.appendChild(style);
    return () => { document.getElementById(id)?.remove(); };
  }, []);
  return null;
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function GeofenceManagementPage() {
  const { theme } = useTheme();

  // ── Map style — default to CARTO Dark to match command-center UI ──
  const [mapStyle, setMapStyle] = useState<MapStyleKey>("dark");

  // ── Geofence data ──
  const [geofences, setGeofences] = useState<GeofenceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // ── Draw / form state ──
  const [drawnCoords, setDrawnCoords] = useState<L.LatLng[] | null>(null);
  const [vertexCount, setVertexCount] = useState(0);
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formType, setFormType] = useState("EXCLUSION");
  const [formSeverity, setFormSeverity] = useState("HIGH");
  const [formAlertEntry, setFormAlertEntry] = useState(true);
  const [formAlertExit, setFormAlertExit] = useState(false);
  const [saving, setSaving] = useState(false);

  // ── Load geofences ──
  const loadGeofences = useCallback(async () => {
    try {
      setLoading(true);
      const res = await getGeofences(false); // include inactive
      setGeofences(res.data);
    } catch {
      setError("Failed to load geofences");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadGeofences(); }, [loadGeofences]);

  // ── Parse GeoJSON boundary to Leaflet positions ──
  const parsePositions = (geojson: string): [number, number][] => {
    try {
      const geo = JSON.parse(geojson);
      return (geo.coordinates?.[0] ?? []).map((c: number[]) => [c[1], c[0]] as [number, number]);
    } catch {
      return [];
    }
  };

  // ── Handle polygon drawn on map ──
  const handlePolygonCreated = useCallback((latlngs: L.LatLng[]) => {
    setDrawnCoords(latlngs);
    setVertexCount(0);
    setError(null);
    setSuccess(null);
  }, []);

  // ── Save geofence ──
  const handleSave = async () => {
    if (!drawnCoords || drawnCoords.length < 3) {
      setError("Draw a polygon on the map first.");
      return;
    }
    if (!formName.trim()) {
      setError("Name is required.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      // Convert Leaflet [lat, lng] → GeoJSON [lon, lat] for backend
      const coordinates = drawnCoords.map((p) => [p.lng, p.lat]);
      const payload: CreateGeofenceRequest = {
        name: formName.trim(),
        description: formDescription.trim() || undefined,
        zone_type: formType,
        severity: formSeverity,
        coordinates,
        alert_on_entry: formAlertEntry,
        alert_on_exit: formAlertExit,
      };
      await createGeofence(payload);
      setSuccess(`Geofence "${formName}" created successfully.`);
      setDrawnCoords(null);
      setFormName("");
      setFormDescription("");
      await loadGeofences();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Failed to create geofence.");
    } finally {
      setSaving(false);
    }
  };

  // ── Delete geofence ──
  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete geofence "${name}"?`)) return;
    try {
      await deleteGeofence(id);
      setSuccess(`Geofence "${name}" deleted.`);
      await loadGeofences();
    } catch {
      setError("Failed to delete geofence.");
    }
  };

  // ── Shared styles ──
  const cardStyle: React.CSSProperties = {
    border: `1px solid ${theme.colors.border}`,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.md,
    background: theme.colors.surfaceAlt,
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "8px 12px",
    border: `1px solid ${theme.colors.border}`,
    borderRadius: theme.radius.sm,
    background: theme.colors.surface,
    color: theme.colors.textPrimary,
    fontSize: 13,
  };

  return (
    <AppLayout>
      <PageContainer title="Geofence Management">
        {/* Inject tile fade CSS once */}
        <InjectTileFadeStyles />

        <div style={{ display: "grid", gap: theme.spacing.lg }}>

          {/* Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Geofence Management</h2>
            <span style={{ fontSize: 12, color: theme.colors.textMuted }}>
              {geofences.length} geofence{geofences.length !== 1 ? "s" : ""} configured
            </span>
          </div>

          {/* Status messages */}
          {error && (
            <div style={{ color: theme.colors.danger, fontSize: 13 }}>{error}</div>
          )}
          {success && (
            <div style={{ color: theme.colors.success, fontSize: 13 }}>{success}</div>
          )}

          {/* Map + Form row */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: theme.spacing.md }}>

            {/* ── Map ── */}
            <div
              style={{
                ...cardStyle,
                padding: 0,
                overflow: "hidden",
                height: 450,
                // relative so the floating selector is positioned correctly
                position: "relative",
              }}
            >
              {/* Floating map style selector — sits above the Leaflet canvas */}
              <MapStyleSelector current={mapStyle} onChange={setMapStyle} />

              <MapContainer
                center={[28.6139, 77.209]}
                zoom={11}
                style={{ width: "100%", height: "100%" }}
                zoomControl={true}
              >
                {/*
                 * DynamicTileLayer: re-keyed on mapStyle so React fully remounts
                 * the TileLayer when the provider changes, triggering a clean
                 * tile swap with the fade-in CSS transition.
                 */}
                <DynamicTileLayer styleKey={mapStyle} />

                <DrawControl
                  onPolygonCreated={handlePolygonCreated}
                  onVertexAdded={setVertexCount}
                />

                {/* Render existing geofences */}
                {geofences.map((gf) => {
                  const positions = parsePositions(gf.boundary_geojson);
                  if (positions.length < 3) return null;
                  return (
                    <Polygon
                      key={gf.id}
                      positions={positions}
                      pathOptions={{
                        color: getSeverityColor(gf.severity),
                        weight: 2,
                        dashArray: gf.is_active ? undefined : "6 4",
                        fillOpacity: gf.is_active ? 0.15 : 0.05,
                      }}
                    >
                      <Popup>
                        <div style={{ fontSize: 12 }}>
                          <strong>{gf.name}</strong><br />
                          Type: {gf.zone_type} | Severity: {gf.severity}<br />
                          Status: {gf.is_active ? "Active" : "Inactive"}
                        </div>
                      </Popup>
                    </Polygon>
                  );
                })}

                {/* Preview polygon while drawing */}
                {drawnCoords && drawnCoords.length >= 3 && (
                  <Polygon
                    positions={drawnCoords.map((p) => [p.lat, p.lng] as [number, number])}
                    pathOptions={{
                      color: "#00E5FF",
                      weight: 2,
                      dashArray: "4 4",
                      fillOpacity: 0.1,
                    }}
                  />
                )}
              </MapContainer>
            </div>

            {/* ── Form ── */}
            <div style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                {drawnCoords ? "Save Geofence" : "Draw Polygon"}
              </div>

              {!drawnCoords && (
                <div style={{ fontSize: 11, color: theme.colors.textMuted, lineHeight: 1.5 }}>
                  {vertexCount === 0 ? (
                    <>Click the polygon tool (top-right) then click on the map to place vertices.</>
                  ) : (
                    <>
                      <strong style={{ color: "#f97316" }}>{vertexCount} vertices</strong> placed.
                      <br />• Click to add more points
                      <br />• Double-click or click first point to finish
                      <br />• Press Enter to complete (min 3 points)
                    </>
                  )}
                </div>
              )}

              {drawnCoords && (
                <div style={{ fontSize: 11, color: theme.colors.textMuted }}>
                  ✅ Polygon captured — {drawnCoords.length} vertices
                </div>
              )}

              <input
                placeholder="Name *"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                style={inputStyle}
              />
              <input
                placeholder="Description (optional)"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                style={inputStyle}
              />

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <select
                  value={formType}
                  onChange={(e) => setFormType(e.target.value)}
                  style={inputStyle}
                >
                  <option value="EXCLUSION">Exclusion Zone</option>
                  <option value="INCLUSION">Inclusion Zone</option>
                  <option value="RESTRICTED">Restricted Area</option>
                  <option value="PATROL">Patrol Zone</option>
                </select>
                <select
                  value={formSeverity}
                  onChange={(e) => setFormSeverity(e.target.value)}
                  style={inputStyle}
                >
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={formAlertEntry}
                  onChange={(e) => setFormAlertEntry(e.target.checked)}
                />
                Alert on Entry
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={formAlertExit}
                  onChange={(e) => setFormAlertExit(e.target.checked)}
                />
                Alert on Exit
              </label>

              <button
                onClick={handleSave}
                disabled={saving || !drawnCoords}
                style={{
                  padding: "10px 16px",
                  border: "none",
                  borderRadius: theme.radius.md,
                  background: drawnCoords ? theme.colors.primary : theme.colors.border,
                  color: "#fff",
                  cursor: drawnCoords ? "pointer" : "not-allowed",
                  fontWeight: 600,
                  fontSize: 13,
                }}
              >
                {saving ? "Saving..." : "Save Geofence"}
              </button>

              {drawnCoords && (
                <button
                  onClick={() => { setDrawnCoords(null); setVertexCount(0); }}
                  style={{
                    padding: "8px 12px",
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: theme.radius.md,
                    background: "transparent",
                    color: theme.colors.textSecondary,
                    cursor: "pointer",
                    fontSize: 12,
                  }}
                >
                  Cancel / Clear
                </button>
              )}
            </div>
          </div>

          {/* ── Geofence Table ── */}
          <div style={cardStyle}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>
              Configured Geofences
            </div>

            {loading ? (
              <div style={{ color: theme.colors.textMuted, fontSize: 12 }}>Loading...</div>
            ) : geofences.length === 0 ? (
              <div style={{ color: theme.colors.textMuted, fontSize: 12 }}>
                No geofences configured. Draw a polygon on the map above to create one.
              </div>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${theme.colors.border}` }}>
                      <th style={{ padding: 8, textAlign: "left" }}>Name</th>
                      <th style={{ padding: 8, textAlign: "left" }}>Type</th>
                      <th style={{ padding: 8, textAlign: "left" }}>Severity</th>
                      <th style={{ padding: 8, textAlign: "left" }}>Status</th>
                      <th style={{ padding: 8, textAlign: "left" }}>Alerts</th>
                      <th style={{ padding: 8, textAlign: "left" }}>Created</th>
                      <th style={{ padding: 8, textAlign: "left" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {geofences.map((gf) => (
                      <tr
                        key={gf.id}
                        style={{ borderBottom: `1px solid ${theme.colors.border}` }}
                      >
                        <td style={{ padding: 8, fontWeight: 500 }}>{gf.name}</td>
                        <td style={{ padding: 8 }}>{gf.zone_type}</td>
                        <td style={{ padding: 8 }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "2px 8px",
                              borderRadius: 4,
                              fontSize: 11,
                              fontWeight: 600,
                              background: getSeverityColor(gf.severity) + "20",
                              color: getSeverityColor(gf.severity),
                            }}
                          >
                            {gf.severity}
                          </span>
                        </td>
                        <td style={{ padding: 8 }}>
                          <span
                            style={{
                              color: gf.is_active ? "#22c55e" : theme.colors.textMuted,
                              fontWeight: 600,
                              fontSize: 11,
                            }}
                          >
                            {gf.is_active ? "● Active" : "○ Inactive"}
                          </span>
                        </td>
                        <td style={{ padding: 8, fontSize: 11 }}>
                          {gf.alert_on_entry && "Entry "}
                          {gf.alert_on_exit && "Exit"}
                          {!gf.alert_on_entry && !gf.alert_on_exit && "—"}
                        </td>
                        <td style={{ padding: 8, fontSize: 11, color: theme.colors.textMuted }}>
                          {gf.created_at
                            ? new Date(gf.created_at).toLocaleDateString()
                            : "—"}
                        </td>
                        <td style={{ padding: 8 }}>
                          <button
                            onClick={() => handleDelete(gf.id, gf.name)}
                            style={{
                              border: "none",
                              borderRadius: 4,
                              background: theme.colors.danger,
                              color: "#fff",
                              padding: "4px 10px",
                              cursor: "pointer",
                              fontSize: 11,
                            }}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>
      </PageContainer>
    </AppLayout>
  );
}
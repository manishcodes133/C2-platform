import { useCallback, useEffect, useState } from "react";
import L from "leaflet";
import MapView from "../../components/MapView";
import { Polygon, Popup, useMap } from "react-leaflet";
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
      position: "bottomright",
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
          <div className="admin-two-column">

            {/* ── Map ── */}
            <div
              style={{
                ...cardStyle,
                padding: 0,
                overflow: "hidden",
                height: 600,
                // relative so the floating selector is positioned correctly
                position: "relative",
              }}
            >
              <MapView mapHeight="100%" externalDrawing disableSavedView disableAutoCenter>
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
              </MapView>
            </div>

            {/* ── Form ── */}
            <div style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                {drawnCoords ? "Save Geofence" : "Draw Polygon"}
              </div>

              {!drawnCoords && (
                <div style={{ fontSize: 11, color: theme.colors.textMuted, lineHeight: 1.5 }}>
                  {vertexCount === 0 ? (
                    <>Click the polygon tool (bottom-right) then click on the map to place vertices.</>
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
                aria-label="Geofence name"
                placeholder="Name *"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                style={inputStyle}
              />
              <input
                aria-label="Geofence description"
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
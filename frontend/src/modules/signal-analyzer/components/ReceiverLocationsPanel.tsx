import { useMemo, type CSSProperties } from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import MapView from "../../../components/MapView";
import useReceiverLocations from "../hooks/useReceiverLocations";
import { hasMapPosition, NO_RECEIVER_LOCATIONS_TEXT } from "../receiverRecords";
import PanelHeaderMeta, { usePanelMaximized } from "./PanelHeaderMeta";

export default function ReceiverLocationsPanel() {
  const { theme } = useTheme();
  const maximized = usePanelMaximized();

  // The page owns fetching; this card only reads the dataset it shares with the Location List.
  const locations = useReceiverLocations((s) => s.locations);
  const loading = useReceiverLocations((s) => s.loading);
  const error = useReceiverLocations((s) => s.error);
  const selectedId = useReceiverLocations((s) => s.selectedId);
  const select = useReceiverLocations((s) => s.select);
  const focusLocation = useReceiverLocations((s) => s.focusLocation);

  // Only receivers with a valid stored position become markers; no power or position is invented.
  const dfSensorMarkers = useMemo(() => locations.filter(hasMapPosition).map((l) => ({
    id: l.id,
    name: l.name ?? "—",
    latitude: l.latitude,
    longitude: l.longitude,
    status: l.status,
  })), [locations]);

  const plotted = dfSensorMarkers.length;
  const total = locations.length;
  const overlay = loading && total === 0 ? { text: "Loading receivers...", color: theme.colors.textSecondary }
    : error && total === 0 ? { text: "Unable to load receivers.", color: theme.colors.danger }
    : error ? { text: "Refresh failed — showing last received data", color: theme.colors.warning }
    : plotted === 0 ? { text: NO_RECEIVER_LOCATIONS_TEXT, color: theme.colors.textSecondary }
    : null;
  // Above Leaflet's panes and controls, inside the existing map container, and never blocking the map.
  const overlayStyle: CSSProperties = { position: "absolute", left: "50%", top: 8, transform: "translateX(-50%)", zIndex: 1000, pointerEvents: "none", maxWidth: "calc(100% - 16px)", padding: "4px 10px", borderRadius: 4, background: `${theme.colors.surface}e6`, border: `1px solid ${theme.colors.border}`, color: overlay?.color, fontSize: 12, fontFamily: theme.typography.fontFamily, textAlign: "center" };

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: theme.spacing.xs, height: maximized ? "100%" : undefined, flex: maximized ? undefined : "1 1 auto", minHeight: 0, overflow: "hidden", boxSizing: "border-box", padding: 0 }}>
      <PanelHeaderMeta>
        <span style={{ color: theme.colors.primary, fontSize: 12, fontWeight: 600, fontFamily: theme.typography.fontFamily }}>{`(${plotted})`}</span>
      </PanelHeaderMeta>

      <div style={{ flex: 1, minHeight: 160, position: "relative" }}>
        <div style={{ position: "absolute", inset: 0 }}>
          <MapView
            dfSensorMarkers={dfSensorMarkers}
            onDfSensorClick={(id) => select(id)}
            highlightedDfSensorId={selectedId}
            mapHeight="100%"
            focusLocation={focusLocation ? { lat: focusLocation.center[0], lng: focusLocation.center[1], zoom: focusLocation.zoom } : null}
          />
        </div>
        {overlay && <div role="status" style={overlayStyle}>{overlay.text}</div>}
      </div>
    </Card>
  );
}

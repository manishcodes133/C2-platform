import { useEffect } from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import MapView from "../../../components/MapView";
import useReceiverLocations from "../hooks/useReceiverLocations";
import PanelHeaderMeta, { usePanelMaximized } from "./PanelHeaderMeta";

export default function ReceiverLocationsPanel() {
  const { theme } = useTheme();
  const maximized = usePanelMaximized();

  const locations = useReceiverLocations((s) => s.locations);
  const loading = useReceiverLocations((s) => s.loading);
  const error = useReceiverLocations((s) => s.error);
  const selectedId = useReceiverLocations((s) => s.selectedId);
  const fetch = useReceiverLocations((s) => s.fetch);
  const select = useReceiverLocations((s) => s.select);
  const focusLocation = useReceiverLocations((s) => s.focusLocation);

  useEffect(() => {
    fetch();
  }, [fetch]);

  const dfSensorMarkers = locations.map((l) => ({
    id: l.id,
    name: l.name,
    latitude: l.latitude,
    longitude: l.longitude,
    power: 0,
    status: l.status,
  }));

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: theme.spacing.xs, height: maximized ? "100%" : undefined, flex: maximized ? undefined : "1 1 auto", minHeight: 0, overflow: "hidden", boxSizing: "border-box", padding: 0 }}>
      <PanelHeaderMeta>
        <span style={{ color: theme.colors.primary, fontSize: 12, fontWeight: 600, fontFamily: theme.typography.fontFamily }}>{`(${locations.length})`}</span>
      </PanelHeaderMeta>

      <div style={{ flex: 1, minHeight: 160, position: "relative" }}>
        {loading && <div style={{ position: "absolute", inset: 0, padding: theme.spacing.md, color: theme.colors.textSecondary, display: "flex", alignItems: "center", justifyContent: "center" }}>Loading receivers...</div>}
        {error && <div style={{ position: "absolute", inset: 0, padding: theme.spacing.md, color: theme.colors.danger, display: "flex", alignItems: "center", justifyContent: "center" }}>Unable to load receivers.</div>}
        {!loading && !error && (
          <div style={{ position: "absolute", inset: 0 }}>
            <MapView
              dfSensorMarkers={dfSensorMarkers}
              onDfSensorClick={(id) => select(id)}
              highlightedDfSensorId={selectedId}
              mapHeight="100%"
              focusLocation={focusLocation ? { lat: focusLocation.center[0], lng: focusLocation.center[1], zoom: focusLocation.zoom } : null}
            />
          </div>
        )}
      </div>
    </Card>
  );
}

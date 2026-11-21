import React, { useEffect } from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import MapView from "../../../components/MapView";
import useReceiverLocations from "../hooks/useReceiverLocations";

export default function ReceiverLocationsPanel({ height }: { height?: number | null }) {
  const { theme } = useTheme();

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
    <Card style={{ display: "flex", flexDirection: "column", gap: theme.spacing.xs, height: height ? `${height}px` : "100%", minHeight: 0, overflow: "hidden", boxSizing: "border-box", padding: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 16px 4px 16px" }}>
        <div style={{
          fontWeight: 600,
          fontSize: "15px",
          color: theme.colors.primary,
          fontFamily: theme.typography.fontFamily,
          letterSpacing: "0.8px",
          textTransform: "uppercase" as const
        }}>Receiver Locations</div>
        <div style={{ color: theme.colors.textSecondary, fontSize: 12, fontFamily: theme.typography.fontFamily }}>{`(${locations.length})`}</div>
      </div>

      <div style={{ flex: 1, minHeight: 300, position: "relative" }}>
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

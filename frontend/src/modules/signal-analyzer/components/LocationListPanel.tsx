import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import useReceiverLocations from "../hooks/useReceiverLocations";
import { hasMapPosition, NO_RECEIVER_LOCATIONS_TEXT } from "../receiverRecords";
import PanelHeaderMeta, { usePanelMaximized } from "./PanelHeaderMeta";

export default function LocationListPanel() {
  const { theme } = useTheme();
  const maximized = usePanelMaximized();

  // The page owns fetching; this card only reads the dataset it shares with the Receiver Locations map.
  const locations = useReceiverLocations((s) => s.locations);
  const loading = useReceiverLocations((s) => s.loading);
  const error = useReceiverLocations((s) => s.error);
  const selectedId = useReceiverLocations((s) => s.selectedId);
  const select = useReceiverLocations((s) => s.select);
  const focusOn = useReceiverLocations((s) => s.focusOn);

  const messageStyle = { padding: theme.spacing.md, color: theme.colors.textSecondary, textAlign: "center" as const, fontFamily: theme.typography.fontFamily };

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm, height: maximized ? "100%" : undefined, flex: maximized ? undefined : "1 1 auto", minHeight: 0, overflow: "hidden", boxSizing: "border-box", padding: 0 }}>
      <PanelHeaderMeta>
        <span style={{ color: theme.colors.primary, fontSize: 12, fontWeight: 600, fontFamily: theme.typography.fontFamily }}>{`(${locations.length})`}</span>
      </PanelHeaderMeta>

      <div className="tactical-scroll" style={{ overflowY: "auto", flex: 1, minHeight: 0, padding: "0 16px 16px 16px" }}>
        {loading && locations.length === 0 ? (
          <div style={messageStyle}>Loading receivers...</div>
        ) : error && locations.length === 0 ? (
          <div style={messageStyle}>Unable to load receivers.</div>
        ) : locations.length === 0 ? (
          <div style={messageStyle}>{NO_RECEIVER_LOCATIONS_TEXT}</div>
        ) : (
          <>
            {error && <div role="status" style={{ padding: `0 0 ${theme.spacing.sm}`, color: theme.colors.warning, fontSize: "11px", fontFamily: theme.typography.fontFamily }}>Refresh failed — showing last received data.</div>}
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: theme.spacing.sm }}>
              {locations.map((loc) => {
                const isSelected = selectedId === loc.id;
                const isOnline = loc.status === "ONLINE";
                const located = hasMapPosition(loc);
                return (
                  <li
                    key={loc.id}
                    onClick={() => {
                      select(loc.id);
                      // Only a receiver with a valid stored position can be shown on the map.
                      if (hasMapPosition(loc)) focusOn(loc.latitude, loc.longitude, 13);
                    }}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                      padding: theme.spacing.sm,
                      borderRadius: theme.radius.sm,
                      border: `1px solid ${isSelected ? theme.colors.primary : theme.colors.border}`,
                      background: isSelected ? `${theme.colors.primary}22` : theme.colors.surfaceAlt,
                      cursor: "pointer",
                      transition: "all 0.2s ease",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div style={{ fontWeight: 600, color: theme.colors.textPrimary, fontFamily: theme.typography.fontFamily, fontSize: "13px" }}>{loc.name ?? "—"}</div>
                      <div
                        title={loc.status === "UNKNOWN" ? "The backend has not reported a status for this receiver" : undefined}
                        style={{
                          fontSize: "10px",
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: 4,
                          backgroundColor: isOnline ? "rgba(0, 255, 156, 0.12)" : "rgba(148, 163, 184, 0.12)",
                          color: isOnline ? theme.colors.success : theme.colors.textSecondary,
                          border: `1px solid ${isOnline ? theme.colors.success + "44" : "rgba(148, 163, 184, 0.3)"}`,
                          fontFamily: theme.typography.fontFamily,
                        }}
                      >
                        {loc.status}
                      </div>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: theme.colors.textSecondary, fontFamily: theme.typography.fontFamily }}>
                      <div>{loc.receiver_type ?? "—"}</div>
                      <div title={located ? undefined : "No valid position reported"} style={{ fontFamily: "monospace" }}>{located ? `${loc.latitude.toFixed(4)}°, ${loc.longitude.toFixed(4)}°` : "—"}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Card>
  );
}

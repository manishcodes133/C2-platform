import React from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import useReceiverLocations from "../hooks/useReceiverLocations";

export default function LocationListPanel({ height }: { height?: number | null }) {
  const { theme } = useTheme();

  const locations = useReceiverLocations((s) => s.locations);
  const loading = useReceiverLocations((s) => s.loading);
  const error = useReceiverLocations((s) => s.error);
  const selectedId = useReceiverLocations((s) => s.selectedId);
  const fetch = useReceiverLocations((s) => s.fetch);
  const select = useReceiverLocations((s) => s.select);
  const focusOn = useReceiverLocations((s) => s.focusOn);

  React.useEffect(() => {
    fetch();
  }, [fetch]);

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm, height: height ? height : "100%", minHeight: 0, overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ fontWeight: 800, color: theme.colors.primary }}>Location List</div>
        <div style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{`Show ${locations.length}`}</div>
      </div>

      <div style={{ overflowY: "auto", flex: 1, minHeight: 0, paddingRight: 4 }}>
        {loading ? (
          <div style={{ padding: theme.spacing.md, color: theme.colors.textSecondary, textAlign: "center" }}>Loading receivers...</div>
        ) : error ? (
          <div style={{ padding: theme.spacing.md, color: theme.colors.textSecondary, textAlign: "center" }}>Unable to load receivers.</div>
        ) : locations.length === 0 ? (
          <div style={{ padding: theme.spacing.md, color: theme.colors.textSecondary, textAlign: "center" }}>No receivers available.</div>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: theme.spacing.sm }}>
            {locations.map((loc, idx) => {
              const isSelected = selectedId === loc.id;
              const isOnline = loc.status === "ONLINE" || loc.status === "CONNECTED";
              return (
                <li
                  key={loc.id}
                  onClick={() => {
                    select(loc.id);
                    focusOn(loc.latitude, loc.longitude, 13);
                  }}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                    padding: theme.spacing.sm,
                    borderRadius: theme.radius.sm,
                    border: `1px solid ${isSelected ? theme.colors.primary : theme.colors.border}`,
                    background: isSelected ? theme.colors.primaryLight ?? theme.colors.surface : theme.colors.surface,
                    cursor: "pointer",
                    transition: "all 0.2s ease",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ fontWeight: 700, color: theme.colors.textPrimary }}>{loc.name}</div>
                    <div
                      style={{
                        fontSize: "0.75em",
                        fontWeight: 600,
                        padding: "2px 6px",
                        borderRadius: 4,
                        backgroundColor: isOnline ? "#22c55e20" : "#94a3b820",
                        color: isOnline ? "#22c55e" : "#94a3b8",
                      }}
                    >
                      {isOnline ? "ONLINE" : "OFFLINE"}
                    </div>
                  </div>
                  
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8em", color: theme.colors.textSecondary }}>
                    <div>{loc.receiver_type || "UNKNOWN"}</div>
                    <div>{loc.latitude.toFixed(4)}°, {loc.longitude.toFixed(4)}°</div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

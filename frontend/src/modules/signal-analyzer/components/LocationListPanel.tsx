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
    <Card style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm, height: height ? `${height}px` : "100%", minHeight: 0, overflow: "hidden", boxSizing: "border-box", padding: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 16px 4px 16px" }}>
        <div style={{
          fontWeight: 600,
          fontSize: "15px",
          color: theme.colors.primary,
          fontFamily: theme.typography.fontFamily,
          letterSpacing: "0.8px",
          textTransform: "uppercase" as const
        }}>Location List</div>
        <div style={{ color: theme.colors.textSecondary, fontSize: 12, fontFamily: theme.typography.fontFamily }}>{`(${locations.length})`}</div>
      </div>

      <div className="tactical-scroll" style={{ overflowY: "auto", flex: 1, minHeight: 0, padding: "0 16px 16px 16px" }}>
        {loading ? (
          <div style={{ padding: theme.spacing.md, color: theme.colors.textSecondary, textAlign: "center", fontFamily: theme.typography.fontFamily }}>Loading receivers...</div>
        ) : error ? (
          <div style={{ padding: theme.spacing.md, color: theme.colors.textSecondary, textAlign: "center", fontFamily: theme.typography.fontFamily }}>Unable to load receivers.</div>
        ) : locations.length === 0 ? (
          <div style={{ padding: theme.spacing.md, color: theme.colors.textSecondary, textAlign: "center", fontFamily: theme.typography.fontFamily }}>No receivers available.</div>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: theme.spacing.sm }}>
            {locations.map((loc) => {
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
                    background: isSelected ? `${theme.colors.primary}22` : theme.colors.surfaceAlt,
                    cursor: "pointer",
                    transition: "all 0.2s ease",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ fontWeight: 600, color: theme.colors.textPrimary, fontFamily: theme.typography.fontFamily, fontSize: "13px" }}>{loc.name}</div>
                    <div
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
                      {isOnline ? "ONLINE" : "OFFLINE"}
                    </div>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: theme.colors.textSecondary, fontFamily: theme.typography.fontFamily }}>
                    <div>{loc.receiver_type || "UNKNOWN"}</div>
                    <div style={{ fontFamily: "monospace" }}>{loc.latitude.toFixed(4)}°, {loc.longitude.toFixed(4)}°</div>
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

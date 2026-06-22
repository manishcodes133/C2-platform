import React from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import useReceiverLocations from "../hooks/useReceiverLocations";

export default function LocationListPanel() {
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
    <Card style={{ display: "flex", flexDirection: "column", gap: theme.spacing.sm, height: "100%", overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ fontWeight: 800, color: theme.colors.primary }}>Location List</div>
        <div style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{`Show ${locations.length}`}</div>
      </div>

      <div style={{ overflowY: "auto", flex: 1, paddingRight: 4 }}>
        {loading ? (
          <div style={{ padding: theme.spacing.md, color: theme.colors.textSecondary }}>Loading...</div>
        ) : error ? (
          <div style={{ padding: theme.spacing.md, color: theme.colors.danger }}>{String(error)}</div>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: theme.spacing.sm }}>
            {locations.map((loc, idx) => {
              const isSelected = selectedId === loc.id;
              return (
                <li
                  key={loc.id}
                  onClick={() => {
                    select(loc.id);
                    focusOn(loc.latitude, loc.longitude, 13);
                  }}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                    borderRadius: theme.radius.sm,
                    border: `1px solid ${theme.colors.border}`,
                    background: isSelected ? theme.colors.primaryLight ?? theme.colors.surface : theme.colors.surface,
                    cursor: "pointer",
                  }}
                >
                  <div style={{ color: theme.colors.textPrimary }}>{loc.name}</div>
                  <div style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{`#${idx + 1}`}</div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

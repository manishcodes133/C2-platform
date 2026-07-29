import { useContext, useMemo } from "react";
import { Alert } from "../types/alert.types";
import { ThemeContext } from "../../../context/ThemeContext";
import { resolveCoordinates } from "../../../utils/resolveAlertCoordinates";

type Props = {
  alerts: Alert[];
};

export default function AlertLocationTable({ alerts }: Props) {
 const { theme, mode } = useContext(ThemeContext);
   const isDark = mode === "dark";
 
  const groupedData = useMemo(() => {
    const map = new Map<
      string,
      { count: number; lat?: number; lon?: number }
    >();

    alerts.forEach((alert) => {
      const key =
        typeof alert.locationName === "string" && alert.locationName
          ? alert.locationName
          : typeof alert.location === "string"
          ? alert.location
          : "Unknown";

      const existing = map.get(key);
      const resolved = resolveCoordinates({
        lat: typeof alert.location === "object" ? alert.location?.lat : null,
        lon: typeof alert.location === "object" ? alert.location?.lon : null,
        cameraId: alert.cameraId,
        providerCameraId: alert.providerCameraId,
      });
      const lat = resolved.lat ?? existing?.lat;
      const lon = resolved.lon ?? existing?.lon;

      map.set(key, {
        count: (existing?.count || 0) + 1,
        lat,
        lon,
      });
    });

    return Array.from(map.entries())
      .map(([location, data]) => ({
        location,
        ...data,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [alerts]);

  return (
    <div
      style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* HEADER */}
      <div
         style={{
    padding: "10px 14px",
    borderBottom: `1px solid ${theme.colors.border}`,
    fontWeight: 700,
    fontSize: 13,
    color: theme.colors.textPrimary,
    background: theme.colors.surface,
    display: "flex",
    alignItems: "center",
    minHeight: 40,
  }}
      >
        Alerts By Location
      </div>

      {/* TABLE */}
      <div style={{ padding: 12, overflowY: "auto" }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: 13,
          }}
        >
          <thead>
            <tr>
              <th style={thStyle}>Location</th>
              <th style={thStyle}>Alerts</th>
              <th style={thStyle}>Lat</th>
              <th style={thStyle}>Lon</th>
            </tr>
          </thead>

          <tbody>
            {groupedData.map((item) => (
              <tr key={item.location}>
                <td style={tdStyle}>{item.location}</td>
                <td style={tdStyleCount}>{item.count}</td>
                <td style={tdStyleMuted}>
                  {typeof item.lat === "number" ? item.lat.toFixed(6) : "-"}
                </td>
                <td style={tdStyleMuted}>
                  {typeof item.lon === "number" ? item.lon.toFixed(6) : "-"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ================= STYLES ================= */

const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "10px 8px",
  color: "#94a3b8",
  fontWeight: 600,
  fontSize: 12,
  borderBottom: "1px solid rgba(255,255,255,0.06)",
};

const tdStyle: React.CSSProperties = {
  padding: "10px 8px",
  color: "#e5eefc",
  borderBottom: "1px solid rgba(255,255,255,0.04)",
};

const tdStyleCount: React.CSSProperties = {
  padding: "10px 8px",
  color: "#00e5ff",
  fontWeight: 700,
  borderBottom: "1px solid rgba(255,255,255,0.04)",
};

const tdStyleMuted: React.CSSProperties = {
  padding: "10px 8px",
  color: "#94a3b8",
  borderBottom: "1px solid rgba(255,255,255,0.04)",
};
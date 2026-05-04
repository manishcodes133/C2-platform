import { VehicleWithTrail } from "../../hooks/useVehicleLiveData";
import { getVehicleStatus, getStatusColor, getTypeLabel, formatLastSeen } from "./utils";
import { useTheme } from "../../context/ThemeContext";

type Props = {
  vehicle: VehicleWithTrail;
  selected: boolean;
  onClick: () => void;
};

export default function VehicleCard({ vehicle, selected, onClick }: Props) {
  const { theme } = useTheme();
  const status = getVehicleStatus(vehicle);
  const statusColor = getStatusColor(status);
  const fuel = vehicle.battery_pct ?? null;

  return (
    <div
      onClick={onClick}
      style={{
        padding: "10px 12px",
        borderRadius: theme.radius.md,
        background: selected ? "rgba(0,229,255,0.06)" : theme.colors.surfaceAlt,
        border: `1px solid ${selected ? "#00E5FF" : theme.colors.border}`,
        cursor: "pointer",
        marginBottom: 6,
        transition: "all 0.15s ease",
        position: "relative",
        overflow: "hidden",
      }}
      onMouseEnter={(e) => {
        if (!selected) e.currentTarget.style.borderColor = "#1A3A5C";
      }}
      onMouseLeave={(e) => {
        if (!selected) e.currentTarget.style.borderColor = theme.colors.border;
      }}
    >
      {/* Left accent bar */}
      {selected && (
        <div style={{
          position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
          background: "#00E5FF", borderRadius: "3px 0 0 3px",
        }} />
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        {/* Status dot */}
        <div style={{
          width: 8, height: 8, borderRadius: "50%",
          background: statusColor,
          boxShadow: `0 0 6px ${statusColor}`,
          flexShrink: 0,
        }} />
        <span style={{
          fontSize: 13, fontWeight: 600,
          color: selected ? "#00E5FF" : theme.colors.textPrimary,
          flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        }}>
          {vehicle.name}
        </span>
        <span style={{
          fontSize: 10, color: theme.colors.textMuted,
          background: theme.colors.surface,
          padding: "1px 6px", borderRadius: 4,
          border: `1px solid ${theme.colors.border}`,
        }}>
          {getTypeLabel(vehicle.type)}
        </span>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 11, color: theme.colors.textSecondary }}>
          {vehicle.speed_kmh} km/h
        </span>
        <span style={{ fontSize: 11, color: theme.colors.textMuted }}>
          {formatLastSeen(vehicle.last_seen)}
        </span>
      </div>

      {/* Battery bar — only shown when data is available */}
      {fuel !== null && (
        <div style={{ height: 3, background: theme.colors.border, borderRadius: 2 }}>
          <div style={{
            height: "100%", borderRadius: 2,
            width: `${fuel}%`,
            background: fuel > 50 ? "#22C55E" : fuel > 25 ? "#FBBF24" : "#FF4D4F",
            transition: "width 0.3s ease",
          }} />
        </div>
      )}
    </div>
  );
}

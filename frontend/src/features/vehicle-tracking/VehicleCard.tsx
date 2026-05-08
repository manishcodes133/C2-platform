import { VehicleWithTrail } from "../../hooks/useVehicleLiveData";
import { getVehicleStatus, getStatusColor, getTypeLabel, formatLastSeen } from "./utils";
import { useTheme } from "../../context/ThemeContext";

// Inline SVG icons for each vehicle type (16×16 viewBox)
const VEHICLE_ICONS: Record<string, string> = {
  VEHICLE_ARMORED: `<rect x="2" y="6" width="12" height="6" rx="1" fill="currentColor"/><rect x="4" y="4" width="6" height="4" rx="1" fill="currentColor" opacity="0.8"/><rect x="7" y="2" width="5" height="2" rx="0.5" fill="currentColor"/>`,
  VEHICLE_PATROL:  `<rect x="2" y="7" width="12" height="5" rx="2" fill="currentColor"/><rect x="4" y="5" width="8" height="4" rx="2" fill="currentColor" opacity="0.8"/><circle cx="5" cy="13" r="1.5" fill="currentColor" opacity="0.6"/><circle cx="11" cy="13" r="1.5" fill="currentColor" opacity="0.6"/>`,
  VEHICLE_TRUCK:   `<rect x="1" y="7" width="8" height="5" rx="1" fill="currentColor"/><rect x="9" y="5" width="6" height="7" rx="1" fill="currentColor" opacity="0.85"/><circle cx="4" cy="13" r="1.5" fill="currentColor" opacity="0.6"/><circle cx="12" cy="13" r="1.5" fill="currentColor" opacity="0.6"/>`,
  VEHICLE_MEDICAL: `<rect x="2" y="6" width="12" height="6" rx="2" fill="currentColor"/><rect x="6" y="7" width="4" height="1.5" rx="0.5" fill="white"/><rect x="7.25" y="6" width="1.5" height="4" rx="0.5" fill="white"/>`,
  VEHICLE_CONVOY:  `<rect x="1" y="7" width="6" height="4" rx="1" fill="currentColor"/><rect x="9" y="6" width="6" height="5" rx="1" fill="currentColor"/><line x1="7" y1="9" x2="9" y2="9" stroke="currentColor" stroke-width="1"/>`,
};

function VehicleTypeIcon({ type, color }: { type: string; color: string }) {
  const paths = VEHICLE_ICONS[type] ?? VEHICLE_ICONS["VEHICLE_PATROL"];
  return (
    <svg
      width="18" height="16" viewBox="0 0 16 16"
      style={{ color, flexShrink: 0 }}
      dangerouslySetInnerHTML={{ __html: paths }}
    />
  );
}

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
        {/* Vehicle type icon */}
        <VehicleTypeIcon type={vehicle.type} color={statusColor} />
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
